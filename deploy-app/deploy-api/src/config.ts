function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT || 3000),
  mongoUri:
    process.env.MONGO_URI?.trim() || "mongodb://mongo:27017/fast_deployer",
  redisUrl: process.env.REDIS_URL?.trim() || "redis://deploy-queue:6379",
  apiSecret: requireEnv("DEPLOY_API_SECRET"),
  domain: process.env.DOMAIN?.trim() || "localhost",
  portRangeStart: Number(process.env.APP_PORT_RANGE_START || 10000),
  portRangeEnd: Number(process.env.APP_PORT_RANGE_END || 19999),
};
