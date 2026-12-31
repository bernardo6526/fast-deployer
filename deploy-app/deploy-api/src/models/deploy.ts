import mongoose, { Document, Schema } from "mongoose";
import { DeploySourceType, DeployStatus } from "@fast-deployer/deploy-queue";

export interface DeployDocument extends Document {
  name: string;
  subdomain: string;
  url: string;
  hostPort: number;
  containerPort: number;
  sourceType: DeploySourceType;
  dockerfile?: string;
  dockerCompose?: string;
  repoUrl?: string;
  branch?: string;
  dockerfilePath?: string;
  composePath?: string;
  status: DeployStatus;
  lastError?: string;
  lastLogs?: string;
  lastDeployedAt?: Date;
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ACTIVE_STATUSES: DeployStatus[] = [
  "queued",
  "building",
  "active",
  "failed",
  "deleting",
];

const deploySchema = new Schema<DeployDocument>(
  {
    name: { type: String, required: true, trim: true },
    subdomain: { type: String, required: true, trim: true, lowercase: true },
    url: { type: String, required: true },
    hostPort: { type: Number, required: true },
    containerPort: { type: Number, required: true, default: 80 },
    sourceType: {
      type: String,
      enum: ["inline-dockerfile", "inline-compose", "git"],
      required: true,
    },
    dockerfile: { type: String },
    dockerCompose: { type: String },
    repoUrl: { type: String },
    branch: { type: String },
    dockerfilePath: { type: String },
    composePath: { type: String },
    status: {
      type: String,
      enum: ["queued", "building", "active", "failed", "deleting", "deleted"],
      default: "queued",
      required: true,
    },
    lastError: { type: String },
    lastLogs: { type: String },
    lastDeployedAt: { type: Date },
    deletedAt: { type: Date },
  },
  { timestamps: true }
);

// Subdomains and host ports must be unique among non-deleted deploys
deploySchema.index(
  { subdomain: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ACTIVE_STATUSES } },
  }
);

deploySchema.index(
  { hostPort: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ACTIVE_STATUSES } },
  }
);

export const DeployModel = mongoose.model<DeployDocument>(
  "Deploy",
  deploySchema
);

export async function allocateFreePort(
  start: number,
  end: number
): Promise<number> {
  const existing = await DeployModel.find(
    { status: { $in: ACTIVE_STATUSES } },
    { hostPort: 1 }
  ).lean();

  const used = new Set(existing.map((d) => d.hostPort));
  for (let port = start; port <= end; port++) {
    if (!used.has(port)) {
      return port;
    }
  }

  throw new Error(`No available host ports in range ${start}-${end}`);
}

export function serializeDeploy(doc: DeployDocument, includeLogs = false) {
  return {
    id: String(doc._id),
    name: doc.name,
    subdomain: doc.subdomain,
    url: doc.url,
    hostPort: doc.hostPort,
    containerPort: doc.containerPort,
    sourceType: doc.sourceType,
    repoUrl: doc.repoUrl,
    branch: doc.branch,
    dockerfilePath: doc.dockerfilePath,
    composePath: doc.composePath,
    status: doc.status,
    active: doc.status === "active",
    lastError: doc.lastError,
    ...(includeLogs ? { lastLogs: doc.lastLogs } : {}),
    lastDeployedAt: doc.lastDeployedAt,
    deletedAt: doc.deletedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
