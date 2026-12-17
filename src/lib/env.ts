import { z } from "zod";

const flag = z.string().optional().transform((v) => v === "true");
const schema = z
  .object({
    DATABASE_URL: z.string().min(1),
    DATABASE_DIRECT_URL: z.string().min(1),
    AUTH_SECRET: z.string().min(32),
    ACK_TOKEN_SECRET: z.string().min(32),
    APP_URL: z.url(),
    EMAIL_PROVIDER: z.enum(["smtp", "resend", "log"]).default("log"),
    EMAIL_FROM: z.string().default("IncidentHub <incidents@example.com>"),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().optional(),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    RESEND_API_KEY: z.string().optional(),
    AI_ENABLED: flag,
    ANTHROPIC_API_KEY: z.string().optional(),
    ANTHROPIC_MODEL: z.string().default("claude-opus-5-5"),
    SIMULATOR_ENABLED: flag,
    OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
    HEARTBEAT_URL: z.string().optional(),
    LOG_LEVEL: z.string().default("info"),
    NODE_ENV: z.string().default("development"),
  })
  .refine((e) => !e.AI_ENABLED || e.ANTHROPIC_API_KEY, { message: "ANTHROPIC_API_KEY is required when AI_ENABLED=true" });

export type Env = z.infer<typeof schema>;

/** Validated on first use, and at startup through instrumentation.ts and the worker. Not cached, so tests can change flags. */
export function env(): Env {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}
