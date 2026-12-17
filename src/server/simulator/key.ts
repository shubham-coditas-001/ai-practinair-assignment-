import { createHash, createHmac } from "node:crypto";

/** Integrations store this, never the plain key. */
export const hashApiKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** Derived from AUTH_SECRET, so the seed and the web app agree without storing the key. Server only. */
export const simulatorKey = (authSecret: string) => createHmac("sha256", authSecret).update("simulator").digest("hex");
