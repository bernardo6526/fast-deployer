variable "hostinger_api_token" {
  description = "Hostinger API bearer token (set via HOSTINGER_API_TOKEN in .env)"
  type        = string
  sensitive   = true
  default     = ""
}

variable "domain" {
  description = "Apex domain managed in Hostinger DNS (set via DOMAIN in .env)"
  type        = string
}

variable "vps_ipv4" {
  description = "Existing VPS IPv4 address used when create_vps is false (set via VPS_HOST in .env)"
  type        = string
  default     = ""
}

variable "dns_ttl" {
  description = "TTL in seconds for managed DNS records"
  type        = number
  default     = 14400
}

variable "subdomains" {
  description = "Optional extra subdomain A records to point at the VPS (e.g. [\"www\", \"api\"])"
  type        = set(string)
  default     = []
}

# --- Optional VPS provisioning (disabled by default to protect existing VPSes) ---

variable "create_vps" {
  description = "Set to true to provision a new Hostinger VPS (false manages DNS only for an existing VPS)"
  type        = bool
  default     = false
}

variable "vps_plan" {
  description = "Hostinger VPS plan identifier (required when create_vps = true)"
  type        = string
  default     = "hostingercom-vps-kvm2-usd-1m"
}

variable "vps_data_center_id" {
  description = "Hostinger data center ID (required when create_vps = true)"
  type        = number
  default     = 13
}

variable "vps_template_id" {
  description = "Hostinger OS template ID (required when create_vps = true)"
  type        = number
  default     = 1002
}

variable "vps_hostname" {
  description = "Hostname for the newly provisioned VPS (defaults to var.domain when empty)"
  type        = string
  default     = ""
}

variable "ssh_key_name" {
  description = "Friendly name for the SSH public key in Hostinger"
  type        = string
  default     = "fast-deployer"
}

variable "ssh_public_key" {
  description = "SSH public key content to attach to a newly provisioned VPS (set via SSH_PUBLIC_KEY in .env)"
  type        = string
  default     = ""
}
