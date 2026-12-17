# MOD-12 Metrics — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Dashboard `/metrics`
```
[Last 30 days ▾] [Severity ▾] [Service ▾] [Team ▾]
┌ MTTR ────────┐ ┌ MTTA ────────┐ ┌ MTTD ────────┐ ┌ Incidents ───┐
│ 48m          │ │ 3m 12s       │ │ 2m 05s       │ │ 14           │
│ ↓ 18% better │ │ goal < 5m ✓  │ │ goal < 5m ✓  │ │ 2 SEV1       │
│ median 41m   │ │ 11 of 14     │ │ 14 of 14     │ │              │
└──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘
MTTR over time (line)             Incidents per week by severity (stacked bar)
Noisiest services (horizontal bar) Follow-through: postmortems, follow-ups, cadence
Table: by service or team
```
MTTR comes first: it is the north-star metric.

**On the incident page:** four small values under the header once available, and in the postmortem.

## Charts
- shadcn `chart` (Recharts). One line or bar series uses `--primary`; severity series use the severity tokens with a text legend.
- Axes start at zero for bars; durations read `1h 20m`, not `80`.
- Tooltips show value, sample size and date range.
- Each chart has "View as table".

## Behaviour
- Trends say "better" or "worse" in words: a falling MTTR is good, so an arrow alone misleads.
- Filters live in the URL, so a view can be shared.
- Each metric has an info `tooltip` with its definition from the spec.
- Clicking a service or bar opens the filtered incident list.
- Empty: "No incidents in this period. Try a longer range."
