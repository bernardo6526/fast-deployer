import { Client, SFTPWrapper } from "ssh2";
import { config } from "../config";

export interface CommandResult {
  stdout: string;
  stderr: string;
  code: number;
}

export class VpsSession {
  constructor(private readonly client: Client) {}

  exec(command: string, allowNonZero = false): Promise<CommandResult> {
    return new Promise((resolve, reject) => {
      this.client.exec(command, (err, stream) => {
        if (err) {
          reject(err);
          return;
        }

        let stdout = "";
        let stderr = "";

        stream.on("data", (chunk: Buffer) => {
          stdout += chunk.toString("utf8");
        });

        stream.stderr.on("data", (chunk: Buffer) => {
          stderr += chunk.toString("utf8");
        });

        stream.on("close", (code: number | null) => {
          const exitCode = code ?? 0;
          if (exitCode !== 0 && !allowNonZero) {
            const detail = (stderr || stdout).trim().slice(-2000);
            reject(
              new Error(
                `Remote command failed (exit ${exitCode}): ${detail || command}`
              )
            );
            return;
          }
          resolve({ stdout, stderr, code: exitCode });
        });
      });
    });
  }

  private getSftp(): Promise<SFTPWrapper> {
    return new Promise((resolve, reject) => {
      this.client.sftp((err, sftp) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(sftp);
      });
    });
  }

  async writeFile(
    remotePath: string,
    content: string,
    mode = 0o644
  ): Promise<void> {
    const sftp = await this.getSftp();
    await new Promise<void>((resolve, reject) => {
      const stream = sftp.createWriteStream(remotePath, { mode });
      stream.on("error", reject);
      stream.on("close", () => resolve());
      stream.end(Buffer.from(content, "utf8"));
    });
    await new Promise<void>((resolve, reject) => {
      sftp.chmod(remotePath, mode, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
}

export async function withVpsSession<T>(
  fn: (session: VpsSession) => Promise<T>
): Promise<T> {
  if (!config.vpsHost) {
    throw new Error("VPS_HOST is not configured on deploy-worker");
  }
  if (!config.sshPrivateKey) {
    throw new Error(
      "SSH_PRIVATE_KEY_B64 (or SSH_PRIVATE_KEY) is not configured on deploy-worker"
    );
  }

  const client = new Client();

  await new Promise<void>((resolve, reject) => {
    client
      .on("ready", () => resolve())
      .on("error", (err) => reject(err))
      .connect({
        host: config.vpsHost,
        port: config.vpsPort,
        username: config.vpsUser,
        privateKey: config.sshPrivateKey,
        readyTimeout: 20_000,
      });
  });

  try {
    return await fn(new VpsSession(client));
  } finally {
    client.end();
  }
}

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}
