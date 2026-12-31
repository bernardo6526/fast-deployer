mock_provider "hostinger" {}

run "dns_only_existing_vps" {
  command = plan

  variables {
    hostinger_api_token = "mock-token"
    domain              = "example.com"
    vps_ipv4            = "203.0.113.10"
    subdomains          = ["www", "api"]
    create_vps          = false
  }

  assert {
    condition     = hostinger_dns_record.apex.zone == "example.com"
    error_message = "Apex DNS record zone should match var.domain."
  }

  assert {
    condition     = hostinger_dns_record.apex.name == "@"
    error_message = "Apex DNS record name should be '@'."
  }

  assert {
    condition     = hostinger_dns_record.apex.value == "203.0.113.10"
    error_message = "Apex DNS record should point to the existing VPS IPv4."
  }

  assert {
    condition     = length(hostinger_dns_record.subdomains) == 2
    error_message = "Expected 2 subdomain A records (www and api)."
  }

  assert {
    condition     = length(hostinger_vps.main) == 0
    error_message = "No VPS should be provisioned when create_vps is false."
  }
}

run "provision_new_vps_with_ssh_key" {
  command = plan

  variables {
    hostinger_api_token = "mock-token"
    domain              = "example.com"
    create_vps          = true
    vps_hostname        = ""
    ssh_public_key      = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMockKeyForTerraformUnitTest test@local"
  }

  assert {
    condition     = length(hostinger_vps.main) == 1
    error_message = "Expected 1 VPS resource when create_vps is true."
  }

  assert {
    condition     = hostinger_vps.main[0].hostname == "example.com"
    error_message = "VPS hostname should default to var.domain."
  }

  assert {
    condition     = length(hostinger_vps_ssh_key.deploy) == 1
    error_message = "Expected 1 SSH key resource when ssh_public_key is provided."
  }
}

run "fails_without_vps_ipv4_when_not_creating_vps" {
  command = plan

  variables {
    hostinger_api_token = "mock-token"
    domain              = "example.com"
    vps_ipv4            = ""
    create_vps          = false
  }

  expect_failures = [
    hostinger_dns_record.apex,
  ]
}
