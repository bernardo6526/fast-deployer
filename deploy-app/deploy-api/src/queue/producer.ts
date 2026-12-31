import { Queue } from "bullmq";
import IORedis from "ioredis";
import {
  DEPLOY_QUEUE_NAME,
  DeployJobPayload,
} from "@fast-deployer/deploy-queue";
import { config } from "../config";

export const redisConnection = new IORedis(config.redisUrl, {
  maxRetriesPerRequest: null,
});

export const deployQueue = new Queue<DeployJobPayload>(DEPLOY_QUEUE_NAME, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: 100,
    removeOnFail: 200,
  },
});

export async function enqueueDeployJob(payload: DeployJobPayload) {
  return deployQueue.add(payload.action, payload, {
    jobId: `${payload.deployId}-${payload.action}-${Date.now()}`,
  });
}
