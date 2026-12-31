function decodePrivateKey(b64Env?: string, rawEnv?: string): string | undefined {
  let key: string | undefined;

  if (b64Env && b64Env.trim().length > 0) {
    const cleaned = b64Env.replace(/\s+/g, "");
    key = Buffer.from(cleaned, "base64").toString("utf8");
  } else if (rawEnv && rawEnv.trim().length > 0) {
    key = rawEnv;
  }

  if (!key) return undefined;

  key = key.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (!key.endsWith("\n")) {
    key += "\n";
  }
  return key;
}

export const config = {
  mongoUri:
    process.env.MONGO_URI?.trim() || "mongodb://mongo:27017/fast_deployer",
  redisUrl: process.env.REDIS_URL?.trim() || "redis://deploy-queue:6379",
  domain: process.env.DOMAIN?.trim() || "",
  vpsHost: process.env.VPS_HOST?.trim() || "",
  vpsUser: process.env.VPS_USER?.trim() || "root",
  vpsPort: Number(process.env.VPS_SSH_PORT || 22),
  sshPrivateKey: decodePrivateKey(
    process.env.SSH_PRIVATE_KEY_B64,
    process.env.SSH_PRIVATE_KEY
  ),
  gitSshPrivateKey: decodePrivateKey(
    process.env.GIT_SSH_PRIVATE_KEY_B64,
    process.env.GIT_SSH_PRIVATE_KEY
  ),
  enableCertbot: process.env.ENABLE_CERTBOT !== "false",
  certbotEmail: process.env.CERTBOT_EMAIL?.trim() || "",
  concurrency: Number(process.env.WORKER_CONCURRENCY || 2),
  remoteAppsDir:
    process.env.REMOTE_APPS_DIR?.trim() || "/opt/fast-deployer/apps",
};
