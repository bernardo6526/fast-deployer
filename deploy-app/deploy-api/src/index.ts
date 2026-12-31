import express from "express";
import mongoose from "mongoose";
import { config } from "./config";
import { requireApiSecret } from "./middleware/auth";
import { deployQueue, redisConnection } from "./queue/producer";
import { deploysRouter } from "./routes/deploys";

async function start() {
  await mongoose.connect(config.mongoUri);
  console.log("[deploy-api] Connected to MongoDB");

  const app = express();
  app.use(express.json({ limit: "1mb" }));
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err instanceof SyntaxError && "body" in err) {
        res.status(400).json({ error: "Invalid JSON request body" });
        return;
      }
      next(err);
    }
  );

  app.get("/health", async (_req, res) => {
    const mongoOk = mongoose.connection.readyState === 1;
    let redisOk = false;
    try {
      redisOk = (await redisConnection.ping()) === "PONG";
    } catch {
      redisOk = false;
    }

    const healthy = mongoOk && redisOk;
    res.status(healthy ? 200 : 503).json({
      status: healthy ? "ok" : "degraded",
      mongo: mongoOk ? "connected" : "disconnected",
      redis: redisOk ? "connected" : "disconnected",
    });
  });

  app.use("/deploys", requireApiSecret, deploysRouter);

  const server = app.listen(config.port, () => {
    console.log(`[deploy-api] Listening on port ${config.port}`);
  });

  const shutdown = async () => {
    console.log("[deploy-api] Shutting down...");
    server.close();
    await deployQueue.close();
    await redisConnection.quit();
    await mongoose.disconnect();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("[deploy-api] Fatal startup error:", err);
  process.exit(1);
});
