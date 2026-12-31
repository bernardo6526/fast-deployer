export const DEPLOY_QUEUE_NAME = "deploys";

export type DeployJobAction = "create" | "update" | "delete";

export type DeploySourceType = "inline-dockerfile" | "inline-compose" | "git";

export type DeployStatus =
  | "queued"
  | "building"
  | "active"
  | "failed"
  | "deleting"
  | "deleted";

export interface DeployJobPayload {
  deployId: string;
  action: DeployJobAction;
  name: string;
  subdomain: string;
  hostPort: number;
  containerPort: number;
  sourceType: DeploySourceType;
  dockerfile?: string;
  dockerCompose?: string;
  repoUrl?: string;
  branch?: string;
  dockerfilePath?: string;
  composePath?: string;
}

export const DEPLOY_NAME_REGEX = /^[a-z0-9][a-z0-9-]{0,49}$/;
export const SUBDOMAIN_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const GIT_SSH_URL_REGEX =
  /^git@[a-zA-Z0-9._-]+:[a-zA-Z0-9._/-]+(?:\.git)?$/;
export const GIT_BRANCH_REGEX = /^[a-zA-Z0-9._/-]{1,100}$/;
export const SAFE_RELATIVE_PATH_REGEX = /^[a-zA-Z0-9._/-]{1,200}$/;
export const OBJECT_ID_REGEX = /^[a-f0-9]{24}$/;

export function isSafeRelativePath(value: string): boolean {
  return (
    SAFE_RELATIVE_PATH_REGEX.test(value) &&
    !value.startsWith("/") &&
    !value.includes("..")
  );
}
