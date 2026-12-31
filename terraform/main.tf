locals {
  effective_vps_ipv4 = var.create_vps ? hostinger_vps.main[0].ipv4_address : var.vps_ipv4
}

# Optional: register an SSH public key in Hostinger when provisioning a new VPS
resource "hostinger_vps_ssh_key" "deploy" {
  count = var.create_vps && var.ssh_public_key != "" ? 1 : 0

  name = var.ssh_key_name
  key  = var.ssh_public_key
}

# Optional: provision or track a Hostinger VPS (disabled by default via create_vps = false)
resource "hostinger_vps" "main" {
  count = var.create_vps ? 1 : 0

  plan           = var.vps_plan
  data_center_id = var.vps_data_center_id
  template_id    = var.vps_template_id
  hostname       = var.vps_hostname != "" ? var.vps_hostname : var.domain
  ssh_key_ids    = length(hostinger_vps_ssh_key.deploy) > 0 ? [hostinger_vps_ssh_key.deploy[0].id] : []

  lifecycle {
    prevent_destroy = true
  }
}

# Apex domain A record (@ -> VPS IPv4)
resource "hostinger_dns_record" "apex" {
  zone  = var.domain
  name  = "@"
  type  = "A"
  value = local.effective_vps_ipv4
  ttl   = var.dns_ttl

  lifecycle {
    precondition {
      condition     = var.create_vps || var.vps_ipv4 != ""
      error_message = "Set VPS_HOST (or TF_VAR_vps_ipv4) when create_vps is false."
    }
  }
}

# Optional subdomain A records (e.g., www, api -> VPS IPv4)
resource "hostinger_dns_record" "subdomains" {
  for_each = var.subdomains

  zone  = var.domain
  name  = each.value
  type  = "A"
  value = local.effective_vps_ipv4
  ttl   = var.dns_ttl
}
