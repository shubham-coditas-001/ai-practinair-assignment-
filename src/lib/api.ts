import { trace } from "@opentelemetry/api";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { DomainError } from "./errors";
import { logger } from "./logger";
import { zodFields } from "./zod-fields";

/** Wraps a Route Handler body: maps errors to the standard shape and adds X-Request-Id. */
export async function runApi(fn: () => Promise<Response>): Promise<Response> {
  const requestId = trace.getActiveSpan()?.spanContext().traceId ?? randomUUID();
  let res: Response;
  try {
    res = await fn();
  } catch (e) {
    if (e instanceof z.ZodError) {
      const details = Object.entries(zodFields(e)).map(([field, message]) => ({ field, message }));
      res = Response.json({ error: { code: "invalid_payload", message: "Invalid payload.", details } }, { status: 422 });
    } else if (e instanceof DomainError) {
      const details = Object.entries(e.fields ?? {}).map(([field, message]) => ({ field, message }));
      res = Response.json({ error: { code: e.code, message: e.message, details } }, { status: e.status });
    } else {
      logger.error({ err: e, requestId }, "request failed");
      res = Response.json({ error: { code: "internal", message: "Unexpected error.", details: [] } }, { status: 500 });
    }
  }
  res.headers.set("X-Request-Id", requestId);
  return res;
}
