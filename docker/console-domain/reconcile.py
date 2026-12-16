#!/usr/bin/env python3
"""Reconcile the Appwrite Console domain with Nginx and Certbot."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time

HOST = re.compile(r"(?=.{1,239}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?\Z")
REVISION = re.compile(r"[a-f0-9]{24}\Z")
RETRY_DELAY = 1800
CERTBOT_HOME = Path('/var/lib/appwrite-console-domain')
RENEW_BEFORE = 30 * 86400


def read_state(path):
    try:
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)) as stream:
            value = json.loads(stream.read(4096))
            return value if isinstance(value, dict) else {}
    except FileNotFoundError:
        return {}


def atomic_write(path, contents):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        pending = Path(stream.name)
        stream.write(contents)
    try:
        pending.chmod(0o644)
        pending.replace(path)
    finally:
        pending.unlink(missing_ok=True)


def run(*command):
    subprocess.run(command, check=True, timeout=300)


def install(config, contents):
    previous = config.read_bytes() if config.exists() else b''
    if contents == previous:
        return
    atomic_write(config, contents)
    try:
        run('nginx', '-t')
        run('systemctl', 'reload', 'nginx')
    except (subprocess.SubprocessError, OSError):
        atomic_write(config, previous)
        raise


def configuration(domain, args, https):
    redirect = f'return 308 https://{domain}$request_uri;' if https else 'return 404;'
    http = f"""server {{
    listen 80;
    server_name {domain};
    location ^~ /.well-known/acme-challenge/ {{
        root {args.webroot};
        try_files $uri =404;
    }}
    location / {{ {redirect} }}
}}
"""
    if not https:
        return http.encode()
    cert = CERTBOT_HOME / 'config/live' / domain
    return (http + f"""
map $http_upgrade $appwrite_managed_connection {{
    default upgrade;
    '' close;
}}
server {{
    listen 443 ssl;
    server_name {domain};
    ssl_certificate {cert}/fullchain.pem;
    ssl_certificate_key {cert}/privkey.pem;
    client_max_body_size 32m;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $appwrite_managed_connection;
    proxy_read_timeout 120s;
    location = /v1/realtime {{ proxy_pass http://127.0.0.1:{args.realtime_port}; }}
    location ^~ /v1/external-services/ {{
        proxy_buffering off;
        proxy_pass http://127.0.0.1:{args.api_port};
    }}
    location ~ ^/v1(/|$) {{ proxy_pass http://127.0.0.1:{args.api_port}; }}
    location / {{ proxy_pass http://127.0.0.1:{args.console_port}; }}
}}
""").encode()


def certificate_valid(domain, seconds=0):
    path = CERTBOT_HOME / 'config/live' / domain
    if not (path / 'privkey.pem').is_file():
        return False

    return subprocess.run(
        ['openssl', 'x509', '-in', str(path / 'cert.pem'), '-checkend', str(seconds), '-noout'],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False, timeout=10,
    ).returncode == 0


def reconcile(args):
    request_path = args.state_dir / 'console-domain-request.state'
    status_path = args.state_dir / 'console-domain-status.state'
    config = Path('/etc/nginx/conf.d/appwrite-managed-console.conf')
    request = read_state(request_path)
    domain = request.get('domain')
    revision = request.get('revision')
    if not isinstance(domain, str) or not isinstance(revision, str) or not REVISION.fullmatch(revision):
        return
    if domain and not HOST.fullmatch(domain):
        return
    status = read_state(status_path)

    def publish(state, retry_after=0):
        updated = {'state': state, 'domain': domain, 'revision': revision, 'retryAfter': retry_after}
        if read_state(request_path) == request and updated != status:
            atomic_write(status_path, json.dumps(updated).encode())

    if not domain:
        install(config, b'')
        publish('disabled')
        return

    valid = certificate_valid(domain)
    needs_certificate = not valid or not certificate_valid(domain, RENEW_BEFORE)
    waiting = status.get('revision') == revision and time.time() < status.get('retryAfter', 0)
    if needs_certificate and waiting:
        return

    try:
        if not valid:
            install(config, configuration(domain, args, https=False))
        if needs_certificate:
            contact = ['--email', args.email] if args.email else ['--register-unsafely-without-email']
            run(args.certbot, 'certonly', '--non-interactive', '--agree-tos', '--keep-until-expiring',
                '--config-dir', str(CERTBOT_HOME / 'config'), '--work-dir', str(CERTBOT_HOME / 'work'),
                '--logs-dir', str(CERTBOT_HOME / 'logs'), '--webroot', '-w', str(args.webroot),
                *contact, '--cert-name', domain, '-d', domain)
        if read_state(request_path) != request:
            return
        install(config, configuration(domain, args, https=True))
        if valid and needs_certificate:
            run('systemctl', 'reload', 'nginx')
        publish('active', int(time.time()) + RETRY_DELAY if needs_certificate and not certificate_valid(domain, RENEW_BEFORE) else 0)
    except (subprocess.SubprocessError, OSError):
        publish('active' if valid and status.get('domain') == domain else 'error', int(time.time()) + RETRY_DELAY)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--state-dir', type=Path, required=True)
    parser.add_argument('--webroot', type=Path, default=Path('/var/www/appwrite-acme'))
    parser.add_argument('--certbot', default='certbot')
    parser.add_argument('--email', default='')
    parser.add_argument('--console-port', type=int, default=3001)
    parser.add_argument('--api-port', type=int, default=9501)
    parser.add_argument('--realtime-port', type=int, default=9502)
    args = parser.parse_args()
    if not re.fullmatch(r'/[a-zA-Z0-9/_-]+', str(args.webroot)):
        parser.error('Provide an absolute webroot path containing letters, numbers, /, _ or -.')
    if any(not 1 <= port <= 65535 for port in (args.console_port, args.api_port, args.realtime_port)):
        parser.error('Ports must be between 1 and 65535.')
    CERTBOT_HOME.mkdir(mode=0o700, exist_ok=True)
    (args.webroot / '.well-known/acme-challenge').mkdir(mode=0o755, parents=True, exist_ok=True)
    reconcile(args)


if __name__ == '__main__':
    main()
