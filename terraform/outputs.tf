output "domain" {
  description = "Managed apex domain"
  value       = var.domain
}

output "vps_ipv4" {
  description = "Target VPS IPv4 address used for DNS records"
  value       = local.effective_vps_ipv4
}

output "vps_id" {
  description = "Provisioned Hostinger VPS ID (null when using an existing VPS)"
  value       = var.create_vps ? hostinger_vps.main[0].id : null
}

output "managed_dns_records" {
  description = "Summary of A records managed by Terraform"
  value = merge(
    { "@" = hostinger_dns_record.apex.value },
    { for sub, rec in hostinger_dns_record.subdomains : sub => rec.value }
  )
}
