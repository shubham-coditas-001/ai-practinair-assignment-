import { context, propagation, SpanStatusCode, trace, type Attributes, type Span } from "@opentelemetry/api";

const tracer = trace.getTracer("incidenthub");

/** Runs fn in a span named "module.operation". Attributes must be IDs or enums, never personal data. */
export async function withSpan<T>(name: string, attributes: Attributes, fn: (span: Span) => Promise<T>): Promise<T> {
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      return await fn(span);
    } catch (e) {
      span.recordException(e as Error);
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw e;
    } finally {
      span.end();
    }
  });
}

export function currentTraceparent(): string | undefined {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  return carrier.traceparent;
}

/** Continues the trace that enqueued a job. */
export function withTraceparent<T>(traceparent: string | undefined, fn: () => Promise<T>): Promise<T> {
  return context.with(propagation.extract(context.active(), traceparent ? { traceparent } : {}), fn);
}

/** Starts the SDK. Does nothing without an OTLP endpoint. */
export async function startTelemetry(serviceName: string) {
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT) return;
  const { NodeSDK } = await import("@opentelemetry/sdk-node");
  const { OTLPTraceExporter } = await import("@opentelemetry/exporter-trace-otlp-http");
  const { PgInstrumentation } = await import("@opentelemetry/instrumentation-pg");
  new NodeSDK({ serviceName, traceExporter: new OTLPTraceExporter(), instrumentations: [new PgInstrumentation()] }).start();
}
