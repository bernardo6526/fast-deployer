import crypto from "crypto";
import { NextFunction, Request, Response } from "express";
import { config } from "../config";

function sha256(value: string): Buffer {
  return crypto.createHash("sha256").update(value).digest();
}

export function requireApiSecret(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.header("authorization") || "";
  const bearerToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const headerKey = req.header("x-api-key")?.trim() || "";
  const provided = bearerToken || headerKey;

  if (!provided) {
    res.status(401).json({ error: "Missing API secret header" });
    return;
  }

  const valid = crypto.timingSafeEqual(
    sha256(provided),
    sha256(config.apiSecret)
  );
  if (!valid) {
    res.status(403).json({ error: "Invalid API secret" });
    return;
  }

  next();
}
