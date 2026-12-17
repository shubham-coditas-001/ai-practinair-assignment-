export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { env } = await import("@/lib/env");
  env();
  const { startTelemetry } = await import("@/lib/telemetry");
  await startTelemetry("incidenthub-web");
}
