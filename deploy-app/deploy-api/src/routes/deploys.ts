import { Request, Response, Router } from "express";
import { z } from "zod";
import {
  DEPLOY_NAME_REGEX,
  DeploySourceType,
  GIT_BRANCH_REGEX,
  GIT_SSH_URL_REGEX,
  isSafeRelativePath,
  OBJECT_ID_REGEX,
  SUBDOMAIN_REGEX,
} from "@fast-deployer/deploy-queue";
import { config } from "../config";
import {
  allocateFreePort,
  DeployModel,
  serializeDeploy,
} from "../models/deploy";
import { enqueueDeployJob } from "../queue/producer";

const relativePathSchema = z
  .string()
  .trim()
  .refine(isSafeRelativePath, "Must be a safe relative path without '..'");

const createDeploySchema = z
  .object({
    name: z
      .string()
      .trim()
      .regex(
        DEPLOY_NAME_REGEX,
        "name must be lowercase alphanumeric with hyphens (1-50 chars)"
      ),
    subdomain: z
      .string()
      .trim()
      .toLowerCase()
      .regex(SUBDOMAIN_REGEX, "subdomain must be a valid DNS label"),
    containerPort: z.number().int().min(1).max(65535).default(80),
    dockerfile: z.string().min(1).max(200_000).optional(),
    dockerCompose: z.string().min(1).max(200_000).optional(),
    repoUrl: z
      .string()
      .trim()
      .regex(
        GIT_SSH_URL_REGEX,
        "repoUrl must be an SSH Git URL (e.g. git@github.com:user/repo.git)"
      )
      .optional(),
    branch: z
      .string()
      .trim()
      .regex(GIT_BRANCH_REGEX, "Invalid git branch name")
      .optional(),
    dockerfilePath: relativePathSchema.optional(),
    composePath: relativePathSchema.optional(),
  })
  .superRefine((data, ctx) => {
    const sources = [data.dockerfile, data.dockerCompose, data.repoUrl].filter(
      Boolean
    );
    if (sources.length !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Provide exactly one source: 'dockerfile', 'dockerCompose', or 'repoUrl'",
      });
    }
  });

const updateDeploySchema = z
  .object({
    containerPort: z.number().int().min(1).max(65535).optional(),
    dockerfile: z.string().min(1).max(200_000).optional(),
    dockerCompose: z.string().min(1).max(200_000).optional(),
    repoUrl: z
      .string()
      .trim()
      .regex(
        GIT_SSH_URL_REGEX,
        "repoUrl must be an SSH Git URL (e.g. git@github.com:user/repo.git)"
      )
      .optional(),
    branch: z
      .string()
      .trim()
      .regex(GIT_BRANCH_REGEX, "Invalid git branch name")
      .optional(),
    dockerfilePath: relativePathSchema.optional(),
    composePath: relativePathSchema.optional(),
  })
  .superRefine((data, ctx) => {
    const sources = [data.dockerfile, data.dockerCompose, data.repoUrl].filter(
      Boolean
    );
    if (sources.length > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Provide at most one source: 'dockerfile', 'dockerCompose', or 'repoUrl'",
      });
    }
  });

function resolveSourceType(input: {
  dockerfile?: string;
  dockerCompose?: string;
  repoUrl?: string;
}): DeploySourceType {
  if (input.dockerfile) return "inline-dockerfile";
  if (input.dockerCompose) return "inline-compose";
  return "git";
}

export const deploysRouter = Router();

// CREATE: save deploy request and enqueue create job
deploysRouter.post("/", async (req, res) => {
  const parsed = createDeploySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      details: parsed.error.flatten(),
    });
    return;
  }

  const input = parsed.data;
  const sourceType = resolveSourceType(input);

  try {
    const hostPort = await allocateFreePort(
      config.portRangeStart,
      config.portRangeEnd
    );

    const deploy = await DeployModel.create({
      name: input.name,
      subdomain: input.subdomain,
      url: `https://${input.subdomain}.${config.domain}`,
      hostPort,
      containerPort: input.containerPort,
      sourceType,
      dockerfile: input.dockerfile,
      dockerCompose: input.dockerCompose,
      repoUrl: input.repoUrl,
      branch: input.repoUrl ? input.branch || "main" : undefined,
      dockerfilePath: input.dockerfilePath,
      composePath: input.composePath,
      status: "queued",
    });

    const job = await enqueueDeployJob({
      deployId: String(deploy._id),
      action: "create",
      name: deploy.name,
      subdomain: deploy.subdomain,
      hostPort: deploy.hostPort,
      containerPort: deploy.containerPort,
      sourceType: deploy.sourceType,
      dockerfile: deploy.dockerfile,
      dockerCompose: deploy.dockerCompose,
      repoUrl: deploy.repoUrl,
      branch: deploy.branch,
      dockerfilePath: deploy.dockerfilePath,
      composePath: deploy.composePath,
    });

    res.status(202).json({
      jobId: job.id,
      deploy: serializeDeploy(deploy),
    });
  } catch (err: unknown) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code: number }).code === 11000
    ) {
      res.status(409).json({
        error: `Subdomain '${input.subdomain}' is already in use by an active deploy`,
      });
      return;
    }
    const message = err instanceof Error ? err.message : "Failed to create deploy";
    res.status(500).json({ error: message });
  }
});

// READ: list stored deploys with active status
deploysRouter.get("/", async (req, res) => {
  try {
    const filter: Record<string, unknown> = {};
    if (req.query.active === "true") {
      filter.status = "active";
    } else if (req.query.includeDeleted === "false") {
      filter.status = { $ne: "deleted" };
    }

    const deploys = await DeployModel.find(filter).sort({ createdAt: -1 });
    res.json({
      count: deploys.length,
      deploys: deploys.map((d) => serializeDeploy(d)),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to list deploys";
    res.status(500).json({ error: message });
  }
});

// READ SINGLE: fetch one deploy including latest logs
deploysRouter.get("/:id", async (req, res) => {
  const deployId = String(req.params.id);
  if (!OBJECT_ID_REGEX.test(deployId)) {
    res.status(400).json({ error: "Invalid deployId format" });
    return;
  }

  try {
    const deploy = await DeployModel.findById(deployId);
    if (!deploy) {
      res.status(404).json({ error: "Deploy not found" });
      return;
    }
    res.json({ deploy: serializeDeploy(deploy, true) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to fetch deploy";
    res.status(500).json({ error: message });
  }
});

// UPDATE: update Dockerfile / compose / Git spec and enqueue update job
async function handleUpdate(req: Request, res: Response) {
  const deployId = String(req.params.id);
  if (!OBJECT_ID_REGEX.test(deployId)) {
    res.status(400).json({ error: "Invalid deployId format" });
    return;
  }

  const parsed = updateDeploySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      details: parsed.error.flatten(),
    });
    return;
  }

  try {
    const deploy = await DeployModel.findById(deployId);
    if (!deploy) {
      res.status(404).json({ error: "Deploy not found" });
      return;
    }
    if (deploy.status === "deleted" || deploy.status === "deleting") {
      res.status(409).json({
        error: `Cannot update deploy in '${deploy.status}' state`,
      });
      return;
    }

    const input = parsed.data;
    if (input.containerPort !== undefined) {
      deploy.containerPort = input.containerPort;
    }

    if (input.dockerfile) {
      deploy.sourceType = "inline-dockerfile";
      deploy.dockerfile = input.dockerfile;
      deploy.dockerCompose = undefined;
      deploy.repoUrl = undefined;
      deploy.branch = undefined;
    } else if (input.dockerCompose) {
      deploy.sourceType = "inline-compose";
      deploy.dockerCompose = input.dockerCompose;
      deploy.dockerfile = undefined;
      deploy.repoUrl = undefined;
      deploy.branch = undefined;
    } else if (input.repoUrl) {
      deploy.sourceType = "git";
      deploy.repoUrl = input.repoUrl;
      deploy.branch = input.branch || deploy.branch || "main";
      deploy.dockerfile = undefined;
      deploy.dockerCompose = undefined;
    } else if (input.branch && deploy.sourceType === "git") {
      deploy.branch = input.branch;
    }

    if (input.dockerfilePath !== undefined) {
      deploy.dockerfilePath = input.dockerfilePath;
    }
    if (input.composePath !== undefined) {
      deploy.composePath = input.composePath;
    }

    deploy.status = "queued";
    deploy.lastError = undefined;
    await deploy.save();

    const job = await enqueueDeployJob({
      deployId: String(deploy._id),
      action: "update",
      name: deploy.name,
      subdomain: deploy.subdomain,
      hostPort: deploy.hostPort,
      containerPort: deploy.containerPort,
      sourceType: deploy.sourceType,
      dockerfile: deploy.dockerfile,
      dockerCompose: deploy.dockerCompose,
      repoUrl: deploy.repoUrl,
      branch: deploy.branch,
      dockerfilePath: deploy.dockerfilePath,
      composePath: deploy.composePath,
    });

    res.status(202).json({
      jobId: job.id,
      deploy: serializeDeploy(deploy),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update deploy";
    res.status(500).json({ error: message });
  }
}

deploysRouter.put("/:id", handleUpdate);
deploysRouter.patch("/:id", handleUpdate);

// DELETE: mark deleting and enqueue delete job
deploysRouter.delete("/:id", async (req, res) => {
  const deployId = String(req.params.id);
  if (!OBJECT_ID_REGEX.test(deployId)) {
    res.status(400).json({ error: "Invalid deployId format" });
    return;
  }

  try {
    const deploy = await DeployModel.findById(deployId);
    if (!deploy) {
      res.status(404).json({ error: "Deploy not found" });
      return;
    }
    if (deploy.status === "deleted") {
      res.status(200).json({ deploy: serializeDeploy(deploy) });
      return;
    }

    deploy.status = "deleting";
    deploy.lastError = undefined;
    await deploy.save();

    const job = await enqueueDeployJob({
      deployId: String(deploy._id),
      action: "delete",
      name: deploy.name,
      subdomain: deploy.subdomain,
      hostPort: deploy.hostPort,
      containerPort: deploy.containerPort,
      sourceType: deploy.sourceType,
      composePath: deploy.composePath,
    });

    res.status(202).json({
      jobId: job.id,
      deploy: serializeDeploy(deploy),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete deploy";
    res.status(500).json({ error: message });
  }
});
