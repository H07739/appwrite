"""Verify Compose readiness on fresh and upgraded fork installations without starting containers."""
import json
import os
import subprocess
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[2]

with tempfile.TemporaryDirectory() as temp:
    config = Path(temp) / 'fork.env'
    env = {**os.environ, 'APPWRITE_FORK_ENV_FILE': str(config)}

    def fork(*args):
        return subprocess.check_output(['./bin/appwrite-fork', *args], env=env, cwd=root)

    def realtime():
        services = json.loads(fork('config', '--format', 'json'))['services']
        service = services['appwrite-realtime']
        assert service['image'] == services['appwrite']['image']
        assert 'appwrite' in service['networks']
        assert 'redis' in service['depends_on']
        assert 'healthcheck' in service
        return service

    fork('init')
    fresh = realtime()
    print('Fresh install has Realtime readiness checks')
    before = config.read_bytes()
    fork('init')
    assert config.read_bytes() == before
    env.update(APPWRITE_FORK_PROXY='nginx', APPWRITE_DOMAIN_REALTIME_PORT='9512')
    upgraded = realtime()
    assert upgraded['ports'][0]['published'] == '9512'
    assert upgraded['healthcheck'] == fresh['healthcheck']
    print('Existing settings and custom Realtime port preserved')
