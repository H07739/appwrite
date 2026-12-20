#!/usr/bin/env bash
set -euo pipefail

mode="${1:?}"
revision="${2:?}"
root=/opt/freesfox/appwrite
export APPWRITE_FORK_ENV_FILE=/var/lib/freesfox/appwrite.env
export APPWRITE_FORK_TAG="windows-${revision:0:12}"
export DEBIAN_FRONTEND=noninteractive
umask 077

if [[ "$mode" == install-online ]]; then
    apt-get -o Acquire::Retries=3 update
    apt-get -o Acquire::Retries=3 install -y --no-install-recommends \
        ca-certificates curl git openssl docker.io docker-buildx docker-compose-v2
    if [[ ! -d "$root/.git" ]]; then
        install -d "$root"
        git -C "$root" init --quiet
    fi
    git -C "$root" fetch --depth 1 https://github.com/H07739/appwrite.git "$revision"
    git -C "$root" checkout --detach FETCH_HEAD
fi

if [[ ! -x "$root/bin/appwrite-fork" ]]; then
    printf '%s\n' 'Appwrite has not been installed in this WSL distribution.' >&2
    exit 1
fi

start_docker() {
    if docker info >/dev/null 2>&1; then return; fi
    install -d /var/log/freesfox
    # The dedicated WSL distribution can run with either WSL init or systemd.
    if [[ -d /run/systemd/system ]]; then
        systemctl start docker
    else
        nohup dockerd </dev/null >> /var/log/freesfox/docker.log 2>&1 &
    fi
    for attempt in $(seq 1 45); do
        if docker info >/dev/null 2>&1; then return; fi
        sleep 2
    done
    if [[ -r /var/log/freesfox/docker.log ]]; then
        tail -n 15 /var/log/freesfox/docker.log >&2
    fi
    printf '%s\n' 'Docker did not start inside WSL.' >&2
    exit 1
}

cd "$root"
start_docker
case "$mode" in
    install-online)
        ./bin/appwrite-fork init
        ./bin/appwrite-fork deploy
        touch /var/lib/freesfox/ready
        ;;
    install-offline)
        ./bin/appwrite-fork init
        [[ -f /var/lib/freesfox/images.tar.gz ]]
        docker load -i /var/lib/freesfox/images.tar.gz
        if ! grep -q '^WHATSAPP_WAHA_IMAGE=' "$APPWRITE_FORK_ENV_FILE"; then
            printf 'WHATSAPP_WAHA_IMAGE=appwrite-fork/windows-waha:%s\n' "$APPWRITE_FORK_TAG" >> "$APPWRITE_FORK_ENV_FILE"
        fi
        ./bin/appwrite-fork up -d --no-build --pull never --wait --wait-timeout 300
        touch /var/lib/freesfox/ready
        unlink /var/lib/freesfox/images.tar.gz
        ;;
    start)
        [[ -f /var/lib/freesfox/ready ]]
        ./bin/appwrite-fork up -d --no-build --pull never --wait --wait-timeout 300
        ;;
    stop)
        ./bin/appwrite-fork stop
        ;;
    status)
        ./bin/appwrite-fork ps
        ;;
    *)
        printf 'Unknown operation %s\n' "$mode" >&2
        exit 1
        ;;
esac
