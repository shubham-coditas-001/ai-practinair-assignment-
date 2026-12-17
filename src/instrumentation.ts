export async function register() {
  // This exact form lets Next.js leave the Node-only code out of the middleware bundle.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { env } = await import("@/lib/env");
    env();
    const { startTelemetry } = await import("@/lib/telemetry");
    await startTelemetry("incidenthub-web");
  }
}
