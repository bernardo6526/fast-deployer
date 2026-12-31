# fast-deployer

An IaC + CI/CD repository to provision and deploy web applications fast.

It packages **Terraform** and **Ansible** inside Docker containers so anyone can provision Hostinger DNS/VPS infrastructure and configure an Ubuntu/Debian VPS (Nginx reverse proxy + load balancer, automatic Let's Encrypt HTTPS via Certbot, and UFW firewall) from Windows, macOS, Linux, or CI/CD without installing either tool locally.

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
| `SSH_PRIVATE_KEY_B64` | Ansible | Single-line base64-encoded SSH private key |
| `HOSTINGER_API_TOKEN` | Terraform | Hostinger API token (`hPanel -> Profile -> API`) |
| `SSH_PUBLIC_KEY` | Optional | SSH public key (only needed if provisioning a new VPS with `create_vps=true`) |
| `DEPLOY_API_SECRET` | deploy-app | Shared secret required in `Authorization: Bearer <secret>` or `x-api-key` on `/deploys` |
| `GIT_SSH_PRIVATE_KEY_B64` | Optional | Base64-encoded SSH private key for cloning private Git repos (`git@github.com:...`) |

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

## Terraform (Hostinger DNS & Optional VPS)

By default (`create_vps = false`), Terraform only manages DNS `A` records (`@` plus any `subdomains`) for your existing VPS so it will never accidentally create or destroy a paid server.

### 1. Build the Terraform Docker image

The Dockerfile pre-installs the Hostinger provider into the image (`TF_DATA_DIR=/opt/terraform-data`), so you don't need to run `terraform init` manually (just rebuild the image if you change providers in `terraform/versions.tf`).

```bash
docker build -f docker/terraform/Dockerfile -t fast-deployer-terraform .
```

### 2. Validate and run unit tests (no API token required)

```powershell
# PowerShell
docker run --rm -v "${PWD}:/workspace" fast-deployer-terraform fmt -check -recursive
docker run --rm -v "${PWD}:/workspace" fast-deployer-terraform validate
docker run --rm -v "${PWD}:/workspace" fast-deployer-terraform test
```

```bash
# Linux / macOS
docker run --rm -v "$(pwd):/workspace" fast-deployer-terraform fmt -check -recursive
docker run --rm -v "$(pwd):/workspace" fast-deployer-terraform validate
docker run --rm -v "$(pwd):/workspace" fast-deployer-terraform test
```

### 3. Plan & apply against Hostinger

```powershell
# PowerShell
docker run --rm --env-file .env -v "${PWD}:/workspace" fast-deployer-terraform plan
docker run --rm -it --env-file .env -v "${PWD}:/workspace" fast-deployer-terraform apply
```

```bash
# Linux / macOS
docker run --rm --env-file .env -v "$(pwd):/workspace" fast-deployer-terraform plan
docker run --rm -it --env-file .env -v "$(pwd):/workspace" fast-deployer-terraform apply
```

*(If your `@` DNS record already exists in Hostinger, import it before applying or review `terraform plan` carefully first.)*

## deploy-app (Microservice Deployment Engine)

`deploy-app/` consists of three decoupled services (`deploy-api`, `deploy-queue`, and `deploy-worker`), each with its own standalone `Dockerfile` under `docker/deploy-app/` so they can be deployed independently or tested together locally via Docker Compose.

### 1. Prepare Docker & Git on your VPS (once)

```powershell
docker run --rm --env-file .env -v "${PWD}:/workspace:ro" fast-deployer-ansible ansible-playbook docker.yml
```

*(For automatic `<subdomain>.<DOMAIN>` routing, also add `subdomains = ["*"]` to your local `terraform/terraform.tfvars` and run `terraform apply`.)*

### 2. Run the full stack locally with Docker Compose

Make sure `DEPLOY_API_SECRET` is set in `.env`, then run from the repo root:

```bash
docker compose -f docker/deploy-app/docker-compose.yml --env-file .env up --build
```

### 3. Deploy `deploy-app` onto your VPS (for GitHub Actions / remote access)

Deploys the stack to `/opt/fast-deployer/control-plane` on your VPS and exposes `deploy-api` over HTTPS at `https://deployer.<DOMAIN>` (customizable via `DEPLOYER_SUBDOMAIN`):

```powershell
docker run --rm --env-file .env -v "${PWD}:/workspace:ro" fast-deployer-ansible ansible-playbook deploy-app.yml
```

Or build each microservice image independently from the repo root:

```bash
docker build -f docker/deploy-app/deploy-queue/Dockerfile -t fast-deployer-queue .
docker build -f docker/deploy-app/deploy-api/Dockerfile -t fast-deployer-api .
docker build -f docker/deploy-app/deploy-worker/Dockerfile -t fast-deployer-worker .
```

### 3. `/deploys` REST API Examples

All `/deploys` endpoints require `Authorization: Bearer <DEPLOY_API_SECRET>` (or `x-api-key: <DEPLOY_API_SECRET>`):

- **Health check:** `GET http://localhost:3000/health`
- **Create deploy (inline Dockerfile):**
  ```bash
  curl -X POST http://localhost:3000/deploys \
    -H "Authorization: Bearer $DEPLOY_API_SECRET" \
    -H "Content-Type: application/json" \
    -d '{"name":"hello-app","subdomain":"hello","containerPort":80,"dockerfile":"FROM nginx:alpine\nRUN echo \"<h1>Hello!</h1>\" > /usr/share/nginx/html/index.html"}'
  ```
- **Create deploy (private Git repo via SSH):**
  ```bash
  curl -X POST http://localhost:3000/deploys \
    -H "Authorization: Bearer $DEPLOY_API_SECRET" \
    -H "Content-Type: application/json" \
    -d '{"name":"my-api","subdomain":"api","containerPort":3000,"repoUrl":"git@github.com:user/private-repo.git","branch":"main"}'
  ```
- **List deploys:** `GET http://localhost:3000/deploys`
- **Inspect deploy + logs:** `GET http://localhost:3000/deploys/<deployId>`
- **Update deploy:** `PUT http://localhost:3000/deploys/<deployId>`
- **Delete deploy:** `DELETE http://localhost:3000/deploys/<deployId>`

## What the Ansible Playbooks Configure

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
│   ├── nginx.yml                   # Nginx + Certbot + UFW playbook
│   ├── docker.yml                  # Docker Engine + Compose v2 + Git playbook
│   └── templates/
│       └── nginx-site.conf.j2      # Jinja2 Nginx reverse proxy / upstream template
├── deploy-app/
│   ├── deploy-api/                 # Express REST producer + MongoDB model
│   ├── deploy-queue/               # BullMQ Redis config + shared TS contract
│   └── deploy-worker/              # BullMQ consumer + SSH/Docker/Nginx/Certbot deployer
├── docker/
│   ├── ansible/
│   │   ├── Dockerfile              # Containerized Ansible control node
│   │   └── entrypoint.sh           # Decodes SSH key from env and runs Ansible
│   ├── deploy-app/
│   │   ├── docker-compose.yml      # Local/single-host harness for deploy-app services
│   │   ├── deploy-api/Dockerfile   # Standalone deploy-api image
│   │   ├── deploy-queue/Dockerfile # Standalone Redis/BullMQ queue image
│   │   └── deploy-worker/Dockerfile# Standalone deploy-worker image
│   └── terraform/
│       ├── Dockerfile              # Containerized Terraform runner
│       └── entrypoint.sh           # Bridges .env vars into TF_VAR_* and runs Terraform
└── terraform/
    ├── versions.tf                 # Terraform & Hostinger provider constraints
    ├── providers.tf                # Hostinger provider configuration
    ├── variables.tf                # Input variables
    ├── main.tf                     # Hostinger DNS (and optional VPS/SSH key) resources
    ├── outputs.tf                  # Exported DNS / VPS outputs
    ├── terraform.tfvars.example    # Local tfvars template
    └── tests/
        └── main.tftest.hcl         # Mocked Terraform unit tests
```
