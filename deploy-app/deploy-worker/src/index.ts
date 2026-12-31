import { Job, Worker } from "bullmq";
import IORedis from "ioredis";
import mongoose from "mongoose";
import {
  DEPLOY_QUEUE_NAME,
  DeployJobPayload,
} from "@fast-deployer/deploy-queue";
import { config } from "./config";
import { DeployStateModel } from "./models/deploy";
import { deployApp, removeApp } from "./services/deployer";

async function processJob(job: Job<DeployJobPayload>): Promise<void> {
  const payload = job.data;
  console.log(
    `[deploy-worker] Processing job ${job.id} (${payload.action}) for deploy ${payload.deployId}`
  );

  try {
    if (payload.action === "create" || payload.action === "update") {
      await DeployStateModel.findByIdAndUpdate(payload.deployId, {
        status: "building",
        lastError: null,
      });

      const logs = await deployApp(payload);

      await DeployStateModel.findByIdAndUpdate(payload.deployId, {
        status: "active",
        lastError: null,
        lastLogs: logs,
        lastDeployedAt: new Date(),
      });
      console.log(
        `[deploy-worker] Deploy ${payload.deployId} is now active`
      );
    } else if (payload.action === "delete") {
      await DeployStateModel.findByIdAndUpdate(payload.deployId, {
        status: "deleting",
        lastError: null,
      });

      const logs = await removeApp(payload);

      await DeployStateModel.findByIdAndUpdate(payload.deployId, {
        status: "deleted",
        lastError: null,
        lastLogs: logs,
        deletedAt: new Date(),
      });
      console.log(
        `[deploy-worker] Deploy ${payload.deployId} deleted cleanly`
      );
    } else {
      throw new Error(`Unsupported deploy action: ${String(payload.action)}`);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(
      `[deploy-worker] Job ${job.id} failed for deploy ${payload.deployId}:`,
      message
    );

    await DeployStateModel.findByIdAndUpdate(payload.deployId, {
      status: "failed",
      lastError: message,
    });
    throw err;
  }
}

async function start() {
  await mongoose.connect(config.mongoUri);
  console.log("[deploy-worker] Connected to MongoDB");

  if (!config.vpsHost || !config.sshPrivateKey) {
    console.warn(
      "[deploy-worker] Warning: VPS_HOST or SSH_PRIVATE_KEY_B64 is not set — jobs will fail until configured"
    );
  }

  const connection = new IORedis(config.redisUrl, {
    maxRetriesPerRequest: null,
  });

  const worker = new Worker<DeployJobPayload>(DEPLOY_QUEUE_NAME, processJob, {
    connection,
    concurrency: config.concurrency,
  });

  worker.on("ready", () => {
    console.log(
      `[deploy-worker] Listening on queue '${DEPLOY_QUEUE_NAME}' (concurrency=${config.concurrency})`
    );
  });

  worker.on("failed", (job, err) => {
    console.error(
      `[deploy-worker] Job ${job?.id ?? "unknown"} failed: ${err.message}`
    );
  });

  const shutdown = async () => {
    console.log("[deploy-worker] Shutting down...");
    await worker.close();
    await connection.quit();
    await mongoose.disconnect();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("[deploy-worker] Fatal startup error:", err);
  process.exit(1);
});
