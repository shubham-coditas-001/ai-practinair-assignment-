"use client";

import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatDuration } from "@/lib/time";

export type WeekPoint = { week: string; range: string; mttr: number | null; sample: number; SEV1: number; SEV2: number; SEV3: number; SEV4: number };

const mttrConfig = { mttr: { label: "MTTR", color: "var(--primary)" } } satisfies ChartConfig;
export function MttrChart({ data }: { data: WeekPoint[] }) {
  return (
    <ChartContainer config={mttrConfig} className="aspect-auto h-56 w-full">
      <LineChart data={data} margin={{ left: 12, right: 12, top: 8 }} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="week" tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis tickFormatter={formatDuration} tickLine={false} axisLine={false} width={64} domain={[0, "auto"]} />
        <ChartTooltip
          content={({ active, payload }) => {
            const p = payload?.[0]?.payload as WeekPoint | undefined;
            if (!active || !p || p.mttr === null) return null;
            return (
              <div className="bg-background rounded-lg border px-2.5 py-1.5 text-xs shadow-xl">
                <p className="font-medium">{p.range}</p>
                <p>MTTR {formatDuration(p.mttr)} ({p.sample} {p.sample === 1 ? "incident" : "incidents"})</p>
              </div>
            );
          }}
        />
        <Line dataKey="mttr" type="linear" stroke="var(--color-mttr)" strokeWidth={2} dot={{ r: 4 }} connectNulls isAnimationActive={false} />
      </LineChart>
    </ChartContainer>
  );
}

const SEVERITIES = ["SEV1", "SEV2", "SEV3", "SEV4"] as const;
const severityConfig = {
  SEV1: { label: "SEV1", color: "var(--sev1)" }, SEV2: { label: "SEV2", color: "var(--sev2)" },
  SEV3: { label: "SEV3", color: "var(--sev3)" }, SEV4: { label: "SEV4", color: "var(--sev4)" },
} satisfies ChartConfig;
export function IncidentsChart({ data }: { data: WeekPoint[] }) {
  return (
    <ChartContainer config={severityConfig} className="aspect-auto h-56 w-full">
      <BarChart data={data} margin={{ left: 0, right: 12, top: 8 }} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="week" tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, p) => (p[0]?.payload as WeekPoint | undefined)?.range} />} />
        <ChartLegend content={<ChartLegendContent />} />
        {SEVERITIES.map((s) => (
          <Bar key={s} dataKey={s} stackId="severity" fill={`var(--color-${s})`} stroke="var(--card)" strokeWidth={1} maxBarSize={40} isAnimationActive={false} />
        ))}
      </BarChart>
    </ChartContainer>
  );
}

export type NoisyService = { key: string; name: string; alerts: number; ignored: number };
const noisyConfig = { alerts: { label: "Alerts", color: "var(--primary)" } } satisfies ChartConfig;
export function NoisyChart({ data }: { data: NoisyService[] }) {
  const router = useRouter();
  return (
    <ChartContainer config={noisyConfig} className="aspect-auto w-full" style={{ height: data.length * 36 + 40 }}>
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 12 }} accessibilityLayer>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
        <YAxis type="category" dataKey="name" width={120} tickLine={false} axisLine={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="alerts" fill="var(--color-alerts)" radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false} className="cursor-pointer"
          onClick={(_, index) => {
            const s = data[index];
            if (s) router.push(`/incidents?service=${encodeURIComponent(s.key)}`);
          }} />
      </BarChart>
    </ChartContainer>
  );
}
