import { config } from "../config";
import { shellQuote, VpsSession } from "./ssh";

function siteName(deployId: string): string {
  return `fast-deployer-${deployId}.conf`;
}

function buildNginxConfig(
  fqdn: string,
  hostPort: number,
  sslEnabled: boolean
): string {
  const proxyBlock = `    location / {
        proxy_pass http://127.0.0.1:${hostPort};
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }`;

  if (sslEnabled) {
    return `# Managed by fast-deployer — do not edit manually.
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    server_name ${fqdn};

    ssl_certificate /etc/letsencrypt/live/${fqdn}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${fqdn}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

${proxyBlock}
}

server {
    listen 80;
    listen [::]:80;
    server_name ${fqdn};

    return 301 https://$host$request_uri;
}
`;
  }

  return `# Managed by fast-deployer — do not edit manually.
server {
    listen 80;
    listen [::]:80;
    server_name ${fqdn};

${proxyBlock}
}
`;
}

export async function configureNginxSite(
  session: VpsSession,
  deployId: string,
  subdomain: string,
  hostPort: number
): Promise<string[]> {
  if (!config.domain) {
    throw new Error("DOMAIN is not configured on deploy-worker");
  }

  const logs: string[] = [];
  const fqdn = `${subdomain}.${config.domain}`;
  const availablePath = `/etc/nginx/sites-available/${siteName(deployId)}`;
  const enabledPath = `/etc/nginx/sites-enabled/${siteName(deployId)}`;
  const certPath = `/etc/letsencrypt/live/${fqdn}/fullchain.pem`;

  const certCheck = await session.exec(
    `test -f ${shellQuote(certPath)}`,
    true
  );
  const certExists = certCheck.code === 0;

  // Write HTTP bootstrap or full HTTPS config
  await session.writeFile(
    availablePath,
    buildNginxConfig(fqdn, hostPort, certExists),
    0o644
  );
  await session.exec(
    `ln -sf ${shellQuote(availablePath)} ${shellQuote(enabledPath)}`
  );
  await session.exec("nginx -t && systemctl reload nginx");
  logs.push(`[nginx] Configured ${fqdn} -> 127.0.0.1:${hostPort}`);

  if (config.enableCertbot && !certExists) {
    const emailArg = config.certbotEmail
      ? `--email ${shellQuote(config.certbotEmail)}`
      : "--register-unsafely-without-email";

    const certRes = await session.exec(
      `certbot certonly --nginx --non-interactive --agree-tos --deploy-hook "systemctl reload nginx" ${emailArg} -d ${shellQuote(fqdn)}`
    );
    logs.push(`[certbot] Issued TLS certificate for ${fqdn}`);
    if (certRes.stdout.trim()) {
      logs.push(certRes.stdout.trim());
    }

    // Rewrite site with full HTTPS + HTTP->HTTPS redirect
    await session.writeFile(
      availablePath,
      buildNginxConfig(fqdn, hostPort, true),
      0o644
    );
    await session.exec("nginx -t && systemctl reload nginx");
    logs.push(`[nginx] Enabled HTTPS for ${fqdn}`);
  }

  return logs;
}

export async function removeNginxSite(
  session: VpsSession,
  deployId: string
): Promise<string[]> {
  const availablePath = `/etc/nginx/sites-available/${siteName(deployId)}`;
  const enabledPath = `/etc/nginx/sites-enabled/${siteName(deployId)}`;

  await session.exec(
    `rm -f ${shellQuote(enabledPath)} ${shellQuote(availablePath)}`
  );
  await session.exec("nginx -t && systemctl reload nginx");
  return [`[nginx] Removed site config ${siteName(deployId)}`];
}
