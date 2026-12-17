import { trace } from "@opentelemetry/api";
import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: process.env.OTEL_SERVICE_NAME ?? "incidenthub-web" },
  mixin() {
    const c = trace.getActiveSpan()?.spanContext();
    return c ? { trace_id: c.traceId, span_id: c.spanId } : {};
  },
  redact: {
    paths: ["password", "passwordHash", "apiKey", "token", "authorization", "cookie", "email", "phone", "body", "rawPayload"].flatMap(
      (k) => [k, `*.${k}`],
    ),
    censor: "[redacted]",
  },
});
