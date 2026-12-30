# fast-deployer

An IaC + CI/CD repository to provision and deploy web applications fast.

It packages an **Ansible control node inside Docker** so anyone can configure an Ubuntu/Debian VPS (Nginx reverse proxy + load balancer, automatic Let's Encrypt HTTPS via Certbot, and UFW firewall) from Windows, macOS, Linux, or CI/CD without installing Ansible locally.

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/) installed locally
- An Ubuntu/Debian VPS reachable over SSH with key-based authentication
- A domain name with its DNS `A` record pointing to your VPS IPv4 address

## Quick Start

### 1. Create your `.env` file

Copy the example environment file (`.env` is gitignored so secrets never get committed):

```powershell
# PowerShell
Copy-Item .env.example .env
```

```bash
# Linux / macOS
cp .env.example .env
```

Edit `.env` and fill in your values:

| Variable | Required | Description |
| --- | --- | --- |
| `VPS_HOST` | Yes | VPS IPv4 address or domain name |
| `VPS_USER` | No | SSH user (defaults to `root`) |
| `DOMAIN` | Yes | Domain name to configure in Nginx and Certbot |
| `CERTBOT_EMAIL` | No | Email for Let's Encrypt account (leave empty to register without one) |
| `SSH_PRIVATE_KEY_B64` | Yes | Single-line base64-encoded SSH private key |

Generate `SSH_PRIVATE_KEY_B64` from your SSH private key:

```powershell
# PowerShell (copies directly to clipboard)
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\.ssh\id_ed25519")) | Set-Clipboard
```

```bash
# Linux / macOS
base64 ~/.ssh/id_ed25519 | tr -d '\n'
```

*(For CI/CD pipelines such as GitHub Actions, the container entrypoint also accepts a raw multiline `SSH_PRIVATE_KEY` environment variable.)*

### 2. Configure your backend services (optional)

Open `ansible/nginx.yml` and adjust `backend_servers` (host/port pairs behind the Nginx load balancer) and `load_balancer_method` (empty for round-robin, or `least_conn` / `ip_hash`).

### 3. Build the Ansible Docker image

Run from the repository root:

```bash
docker build -f docker/ansible/Dockerfile -t fast-deployer-ansible .
```

### 4. Preview changes (dry-run)

Verify your connection and see what Ansible would change before applying:

```powershell
# PowerShell
docker run --rm --env-file .env -v "${PWD}:/workspace:ro" fast-deployer-ansible ansible-playbook nginx.yml --check --diff
```

```bash
# Linux / macOS
docker run --rm --env-file .env -v "$(pwd):/workspace:ro" fast-deployer-ansible ansible-playbook nginx.yml --check --diff
```

### 5. Deploy to your VPS

```powershell
# PowerShell
docker run --rm --env-file .env -v "${PWD}:/workspace:ro" fast-deployer-ansible
```

```bash
# Linux / macOS
docker run --rm --env-file .env -v "$(pwd):/workspace:ro" fast-deployer-ansible
```

## What the Playbook Configures

- Installs **Nginx**, **Certbot**, and **UFW**
- Allows `OpenSSH` and `Nginx Full` (`80`/`443`) before enabling **UFW** (default incoming: deny)
- Bootstraps HTTP and obtains a **Let's Encrypt** TLS certificate automatically if one does not exist yet
- Configures **Nginx** as an HTTPS reverse proxy & load balancer with HTTP → HTTPS (`301`) redirects and standard forwarding headers
- Enables `certbot.timer` for automatic certificate renewal

## Repository Structure

```text
.
├── .env.example                    # Environment variable template
├── ansible/
│   ├── ansible.cfg                 # Ansible defaults
│   ├── inventory.yml               # Reads VPS_HOST / VPS_USER from env
│   ├── nginx.yml                   # Main Nginx + Certbot + UFW playbook
│   └── templates/
│       └── nginx-site.conf.j2      # Jinja2 Nginx reverse proxy / upstream template
└── docker/
    └── ansible/
        ├── Dockerfile              # Containerized Ansible control node
        └── entrypoint.sh           # Decodes SSH key from env and runs Ansible
```
