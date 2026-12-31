import mongoose, { Document, Schema } from "mongoose";
import { DeployStatus } from "@fast-deployer/deploy-queue";

export interface DeployStateDocument extends Document {
  status: DeployStatus;
  lastError?: string;
  lastLogs?: string;
  lastDeployedAt?: Date;
  deletedAt?: Date;
}

const deployStateSchema = new Schema<DeployStateDocument>(
  {
    status: {
      type: String,
      enum: ["queued", "building", "active", "failed", "deleting", "deleted"],
      required: true,
    },
    lastError: { type: String },
    lastLogs: { type: String },
    lastDeployedAt: { type: Date },
    deletedAt: { type: Date },
  },
  {
    collection: "deploys",
    strict: false,
    timestamps: true,
  }
);

export const DeployStateModel = mongoose.model<DeployStateDocument>(
  "DeployState",
  deployStateSchema
);
