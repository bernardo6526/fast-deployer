#!/usr/bin/env bash
set -euo pipefail

mkdir -p /root/.ssh
chmod 700 /root/.ssh

KEY_PATH="/root/.ssh/id_ansible"

if [[ -n "${SSH_PRIVATE_KEY_B64:-}" ]]; then
    printf '%s' "$SSH_PRIVATE_KEY_B64" | tr -d ' \t\r\n' | base64 -d > "$KEY_PATH"
elif [[ -n "${SSH_PRIVATE_KEY:-}" ]]; then
    printf '%s\n' "$SSH_PRIVATE_KEY" > "$KEY_PATH"
fi

if [[ -f "$KEY_PATH" ]]; then
    sed -i 's/\r$//' "$KEY_PATH"
    # OpenSSH requires private keys to end with a newline
    if [[ -n "$(tail -c 1 "$KEY_PATH")" ]]; then
        printf '\n' >> "$KEY_PATH"
    fi
    chmod 600 "$KEY_PATH"
    export ANSIBLE_PRIVATE_KEY_FILE="$KEY_PATH"
fi

exec "$@"
