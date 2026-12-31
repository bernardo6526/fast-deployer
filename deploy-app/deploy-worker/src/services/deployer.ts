import {
  DeployJobPayload,
  GIT_BRANCH_REGEX,
  GIT_SSH_URL_REGEX,
  isSafeRelativePath,
  OBJECT_ID_REGEX,
  SUBDOMAIN_REGEX,
} from "@fast-deployer/deploy-queue";
import { config } from "../config";
import { configureNginxSite, removeNginxSite } from "./nginx";
import { shellQuote, VpsSession, withVpsSession } from "./ssh";

const MAX_LOG_LENGTH = 16_000;

function trimLogs(lines: string[]): string {
  const combined = lines.join("\n").trim();
  if (combined.length <= MAX_LOG_LENGTH) return combined;
  return combined.slice(combined.length - MAX_LOG_LENGTH);
}

function assertValidPayload(payload: DeployJobPayload): void {
  if (!OBJECT_ID_REGEX.test(payload.deployId)) {
    throw new Error(`Invalid deployId: ${payload.deployId}`);
  }
  if (!SUBDOMAIN_REGEX.test(payload.subdomain)) {
    throw new Error(`Invalid subdomain: ${payload.subdomain}`);
  }
  if (
    !Number.isInteger(payload.hostPort) ||
    payload.hostPort < 1024 ||
    payload.hostPort > 65535
  ) {
    throw new Error(`Invalid hostPort: ${payload.hostPort}`);
  }
  if (
    !Number.isInteger(payload.containerPort) ||
    payload.containerPort < 1 ||
    payload.containerPort > 65535
  ) {
    throw new Error(`Invalid containerPort: ${payload.containerPort}`);
  }
  if (payload.repoUrl && !GIT_SSH_URL_REGEX.test(payload.repoUrl)) {
    throw new Error("Invalid repoUrl format");
  }
  if (payload.branch && !GIT_BRANCH_REGEX.test(payload.branch)) {
    throw new Error("Invalid git branch format");
  }
  if (payload.dockerfilePath && !isSafeRelativePath(payload.dockerfilePath)) {
    throw new Error("Invalid dockerfilePath");
  }
  if (payload.composePath && !isSafeRelativePath(payload.composePath)) {
    throw new Error("Invalid composePath");
  }
}

async function buildAndRunDockerfile(
  session: VpsSession,
  deployId: string,
  buildContextDir: string,
  dockerfileRelPath: string,
  hostPort: number,
  containerPort: number,
  logs: string[]
): Promise<void> {
  const imageTag = `fast-deployer-${deployId}:latest`;
  const containerName = `fast-deployer-${deployId}`;

  const buildRes = await session.exec(
    `cd ${shellQuote(buildContextDir)} && docker build -f ${shellQuote(dockerfileRelPath)} -t ${shellQuote(imageTag)} .`
  );
  logs.push(`[docker] Built image ${imageTag}`);
  if (buildRes.stdout.trim()) logs.push(buildRes.stdout.trim());

  await session.exec(`docker rm -f ${shellQuote(containerName)}`, true);

  const runRes = await session.exec(
    `docker run -d --name ${shellQuote(containerName)} --restart unless-stopped -p 127.0.0.1:${hostPort}:${containerPort} ${shellQuote(imageTag)}`
  );
  logs.push(
    `[docker] Started container ${containerName} on 127.0.0.1:${hostPort}->${containerPort} (${runRes.stdout.trim()})`
  );
}

async function runDockerCompose(
  session: VpsSession,
  deployId: string,
  workDir: string,
  composeRelPath: string,
  hostPort: number,
  logs: string[]
): Promise<void> {
  const projectName = `fast-deployer-${deployId}`;
  const upRes = await session.exec(
    `cd ${shellQuote(workDir)} && APP_PORT=${hostPort} docker compose -p ${shellQuote(projectName)} -f ${shellQuote(composeRelPath)} up -d --build --remove-orphans`
  );
  logs.push(`[docker-compose] Started project ${projectName}`);
  if (upRes.stdout.trim()) logs.push(upRes.stdout.trim());
  if (upRes.stderr.trim()) logs.push(upRes.stderr.trim());
}

async function clonePrivateGitRepo(
  session: VpsSession,
  deployId: string,
  repoUrl: string,
  branch: string,
  targetDir: string,
  logs: string[]
): Promise<void> {
  if (!config.gitSshPrivateKey) {
    throw new Error(
      "GIT_SSH_PRIVATE_KEY_B64 (or GIT_SSH_PRIVATE_KEY) is required to clone private Git repositories"
    );
  }

  const tempKeyPath = `/tmp/fd-git-key-${deployId}`;
  await session.writeFile(tempKeyPath, config.gitSshPrivateKey, 0o600);

  try {
    await session.exec(`rm -rf ${shellQuote(targetDir)}`);
    const sshCmd = `ssh -i ${tempKeyPath} -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new`;
    const cloneRes = await session.exec(
      `GIT_SSH_COMMAND=${shellQuote(sshCmd)} git clone --depth 1 --branch ${shellQuote(branch)} ${shellQuote(repoUrl)} ${shellQuote(targetDir)}`
    );
    logs.push(`[git] Cloned ${repoUrl} (${branch})`);
    if (cloneRes.stderr.trim()) logs.push(cloneRes.stderr.trim());
  } finally {
    // Always remove the temporary SSH key immediately after clone
    await session.exec(`rm -f ${shellQuote(tempKeyPath)}`, true);
  }
}

export async function deployApp(payload: DeployJobPayload): Promise<string> {
  assertValidPayload(payload);
  const logs: string[] = [];
  const appDir = `${config.remoteAppsDir}/${payload.deployId}`;

  await withVpsSession(async (session) => {
    await session.exec(`mkdir -p ${shellQuote(appDir)}`);

    if (payload.sourceType === "inline-dockerfile") {
      if (!payload.dockerfile) {
        throw new Error("Missing inline Dockerfile content");
      }
      await session.writeFile(`${appDir}/Dockerfile`, payload.dockerfile, 0o644);
      await buildAndRunDockerfile(
        session,
        payload.deployId,
        appDir,
        "Dockerfile",
        payload.hostPort,
        payload.containerPort,
        logs
      );
    } else if (payload.sourceType === "inline-compose") {
      if (!payload.dockerCompose) {
        throw new Error("Missing inline dockerCompose content");
      }
      await session.writeFile(
        `${appDir}/docker-compose.yml`,
        payload.dockerCompose,
        0o644
      );
      await runDockerCompose(
        session,
        payload.deployId,
        appDir,
        "docker-compose.yml",
        payload.hostPort,
        logs
      );
    } else {
      if (!payload.repoUrl) {
        throw new Error("Missing repoUrl for git deployment");
      }
      const repoDir = `${appDir}/repo`;
      await clonePrivateGitRepo(
        session,
        payload.deployId,
        payload.repoUrl,
        payload.branch || "main",
        repoDir,
        logs
      );

      if (payload.composePath) {
        await runDockerCompose(
          session,
          payload.deployId,
          repoDir,
          payload.composePath,
          payload.hostPort,
          logs
        );
      } else {
        await buildAndRunDockerfile(
          session,
          payload.deployId,
          repoDir,
          payload.dockerfilePath || "Dockerfile",
          payload.hostPort,
          payload.containerPort,
          logs
        );
      }
    }

    const nginxLogs = await configureNginxSite(
      session,
      payload.deployId,
      payload.subdomain,
      payload.hostPort
    );
    logs.push(...nginxLogs);
  });

  return trimLogs(logs);
}

export async function removeApp(payload: DeployJobPayload): Promise<string> {
  if (!OBJECT_ID_REGEX.test(payload.deployId)) {
    throw new Error(`Invalid deployId: ${payload.deployId}`);
  }

  const logs: string[] = [];
  const appDir = `${config.remoteAppsDir}/${payload.deployId}`;
  const projectName = `fast-deployer-${payload.deployId}`;
  const containerName = `fast-deployer-${payload.deployId}`;
  const imageTag = `fast-deployer-${payload.deployId}:latest`;

  await withVpsSession(async (session) => {
    // Tear down any compose stack if present
    await session.exec(
      `if [ -f ${shellQuote(`${appDir}/docker-compose.yml`)} ]; then cd ${shellQuote(appDir)} && docker compose -p ${shellQuote(projectName)} down --rmi local --remove-orphans; fi`,
      true
    );
    if (payload.composePath && isSafeRelativePath(payload.composePath)) {
      await session.exec(
        `if [ -f ${shellQuote(`${appDir}/repo/${payload.composePath}`)} ]; then cd ${shellQuote(`${appDir}/repo`)} && docker compose -p ${shellQuote(projectName)} -f ${shellQuote(payload.composePath)} down --rmi local --remove-orphans; fi`,
        true
      );
    }

    // Remove standalone container and image if present
    await session.exec(`docker rm -f ${shellQuote(containerName)}`, true);
    await session.exec(`docker rmi -f ${shellQuote(imageTag)}`, true);
    logs.push(`[docker] Removed container/image for ${payload.deployId}`);

    // Remove remote working directory
    await session.exec(`rm -rf ${shellQuote(appDir)}`);
    logs.push(`[fs] Removed ${appDir}`);

    // Remove Nginx reverse proxy config
    const nginxLogs = await removeNginxSite(session, payload.deployId);
    logs.push(...nginxLogs);
  });

  return trimLogs(logs);
}
