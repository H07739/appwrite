#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 3 ]]; then
    printf 'Usage: %s <clean source checkout> <working directory> <output.exe>\n' "$0" >&2
    exit 2
fi

tool="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
source_root="$(cd -- "$1" && pwd)"
mkdir -p -- "$2"
work="$(cd -- "$2" && pwd)"
output="$(realpath -m -- "$3")"
revision="$(git -C "$source_root" rev-parse HEAD)"
export APPWRITE_FORK_ENV_FILE="$work/build.env"
export APPWRITE_FORK_TAG="windows-${revision:0:12}"

if [[ -n "$(git -C "$source_root" status --porcelain)" ]]; then
    printf '%s\n' 'Build the offline installer from a clean checkout without server data or credentials.' >&2
    exit 1
fi

if [[ ! -s "$work/wsl-x64.msi" ]]; then
    printf '%s\n' 'Place the official Microsoft x64 WSL MSI in the working directory as wsl-x64.msi.' >&2
    exit 1
fi

cd "$source_root"
./bin/appwrite-fork init
if [[ "${FREESFOX_USE_BUILT_IMAGES:-0}" != 1 ]]; then
    ./bin/appwrite-fork build appwrite appwrite-console appwrite-task-stats-resources \
        appwrite-worker-executions appwrite-worker-functions appwrite-worker-mails \
        appwrite-worker-webhooks whatsapp-web
fi

mapfile -t images < <(./bin/appwrite-fork config --images | sort -u)
waha=
for image in "${images[@]}"; do
    if [[ "$image" != appwrite-fork/* ]]; then
        docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image"
    fi
    if [[ "$image" == devlikeapro/waha:* ]]; then
        waha="$image"
    fi
done
if [[ -z "$waha" ]]; then
    printf '%s\n' 'The expected WhatsApp runtime is absent from fork configuration.' >&2
    exit 1
fi
waha_tag="appwrite-fork/windows-waha:$APPWRITE_FORK_TAG"
docker tag "$waha" "$waha_tag"
for index in "${!images[@]}"; do
    if [[ "${images[$index]}" == "$waha" ]]; then images[$index]="$waha_tag"; fi
done
runtimes=(
    openruntimes/node:v5-22 openruntimes/static:v5-1
    openruntimes/python:v5-3.12 openruntimes/go:v5-1.24
    ghcr.io/open-runtimes/orchestrator/job-sidecar:5.0.0
)
for image in "${runtimes[@]}"; do
    docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image"
done
docker save "${images[@]}" "${runtimes[@]}" | gzip -1 > "$work/images.tar.gz"

cat > "$work/Dockerfile.rootfs" <<'DOCKERFILE'
FROM ubuntu:24.04
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    ca-certificates curl git openssl docker.io docker-buildx docker-compose-v2 iptables \
    && apt-get clean && rm -rf /var/lib/apt/lists/*
DOCKERFILE
docker build -t freesfox-appwrite-wsl-rootfs:ubuntu-24.04 - < "$work/Dockerfile.rootfs"
container="$(docker create freesfox-appwrite-wsl-rootfs:ubuntu-24.04)"
trap 'docker rm "$container" >/dev/null' EXIT
docker export "$container" | gzip -1 > "$work/ubuntu.tar.gz"
git archive --format=tar "$revision" | gzip -1 > "$work/source.tar.gz"

cd "$tool"
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath \
    -ldflags="-s -w -X main.revision=$revision" -o "$work/launcher.exe" .
python3 "$tool/append-payload.py" "$work" "$output"
