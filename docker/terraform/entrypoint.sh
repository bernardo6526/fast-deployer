#!/bin/sh
set -eu

# Bridge shared .env variables into TF_VAR_* when not explicitly overridden
if [ -n "${DOMAIN:-}" ] && [ -z "${TF_VAR_domain:-}" ]; then
    export TF_VAR_domain="$DOMAIN"
fi

if [ -n "${VPS_HOST:-}" ] && [ -z "${TF_VAR_vps_ipv4:-}" ]; then
    export TF_VAR_vps_ipv4="$VPS_HOST"
fi

if [ -n "${HOSTINGER_API_TOKEN:-}" ] && [ -z "${TF_VAR_hostinger_api_token:-}" ]; then
    export TF_VAR_hostinger_api_token="$HOSTINGER_API_TOKEN"
fi

if [ -n "${SSH_PUBLIC_KEY:-}" ] && [ -z "${TF_VAR_ssh_public_key:-}" ]; then
    export TF_VAR_ssh_public_key="$SSH_PUBLIC_KEY"
fi

# Allow running either `terraform <subcmd>` or shorthand `<subcmd>` (e.g. `plan`, `validate`)
if [ "${1:-}" = "terraform" ]; then
    exec "$@"
fi

exec terraform "$@"
