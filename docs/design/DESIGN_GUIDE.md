# IncidentHub design guide (parent)

Every module's `design.md` **inherits this guide** and records only what is specific to that module. If a pattern is needed twice, move it here.

Library: **shadcn/ui** on Tailwind CSS, with lucide icons and Recharts through shadcn `chart`.

## 1. Principles
1. **Readable under stress.** The user may be woken at 3 a.m. State first, detail second.
2. **One primary action per view.** The next step is always obvious.
3. **Never colour alone.** Severity and status always pair colour with text.
4. **Live but calm.** New data appears without moving what the user is reading or typing.
5. **Safe speed.** Frequent actions take one click; irreversible or public ones are confirmed.

## 2. Tokens
shadcn/ui setup: `new-york` style, `zinc` base, CSS variables on. Components use semantic classes (`bg-background`, `text-muted-foreground`), never raw hex or palette classes such as `bg-red-600`. Add these variables to `globals.css`:

| Token | Light (white text on it) | Contrast | Dark (as text) | Contrast on `#18181b` |
|---|---|---|---|---|
| `--primary` | `#4338ca` | 7.9 | `#a5b4fc` | 8.9 |
| `--sev1` | `#b91c1c` | 6.5 | `#fca5a5` | 9.3 |
| `--sev2` | `#c2410c` | 5.2 | `#fdba74` | 10.5 |
| `--sev3` | `#a16207` | 4.9 | `#fde047` | 13.4 |
| `--sev4` | `#1d4ed8` | 6.7 | `#93c5fd` | 9.8 |
| `--success` | `#15803d` | 5.0 | `#86efac` | 12.6 |
| `--neutral` | `#52525b` | 7.7 | `#a1a1aa` | 6.9 |

All pass WCAG AA (4.5). In dark mode, filled badges use the dark value as background with `#18181b` text, giving the same ratio. `--destructive` is for destructive *actions* only, not severity.

### Semantic mapping
| Concept | Values → token |
|---|---|
| Incident severity | SEV1 `sev1` · SEV2 `sev2` · SEV3 `sev3` · SEV4 `sev4` |
| Alert severity | critical `sev1` · high `sev2` · warning `sev3` · info `sev4` |
| Incident status | Investigating `sev1` · Identified `sev2` · Monitoring `sev4` · Resolved `success` |
| Alert status | triggered `sev1` · acked `sev4` · resolved `success` |
| Service health | operational `success` · degraded `sev3` · outage `sev1` |
| Task status | todo `neutral` · in progress `sev4` · done `success` |

**Severity is a filled badge; status is an outline badge with a dot.** This keeps the two distinguishable side by side.

### Type, space, shape
- Geist Sans for UI; Geist Mono for IDs, versions, fingerprints, payloads.
- Page title `text-2xl font-semibold`; section `text-lg font-medium`; body `text-sm`; meta `text-xs text-muted-foreground`.
- Timers and metrics use `tabular-nums` so digits do not jump.
- Page padding `p-4 md:p-6`; between sections `gap-6`; inside cards `gap-4`. Radius `0.5rem`.

## 3. App shell
- shadcn `sidebar`: Home, Alerts, Incidents, Postmortems, Services, On-call, Metrics, Admin. Hide what the role cannot open. Below `md` it becomes a `sheet`.
- Top bar: breadcrumb, search (`command`, Ctrl/Cmd+K), **Declare incident** (Responder, Admin) or **Report issue** (Viewer), notification bell, user menu with theme switch.
- Declare is reachable from every page, so declaring takes at most 3 clicks.

## 4. Components
| Need | Use |
|---|---|
| Lists | `table` + TanStack Table; filters above, stored in the URL; cursor pagination |
| Forms | `form` (React Hook Form + Zod), one column, labels above fields |
| Short create/edit | `dialog`; `sheet` when the page behind must stay visible |
| Irreversible or public action | `alert-dialog` that states the consequence |
| Choose user/service | `popover` + `command` combobox |
| Dates | `calendar` in `popover`; show timezone |
| Action result | `sonner` toast; form errors stay inline |
| Persistent warning | `alert` at the top of the page |
| Loading | `skeleton` shaped like the content; no full-page spinner |

Shared components in `src/components/shared/`, built once:
`SeverityBadge`, `StatusBadge`, `UserAvatar`, `ServiceChip`, `RelativeTime`, `DurationTimer`, `EmptyState`, `ErrorState`, `AiDraftBanner`, `LiveIndicator`, `PageHeader`.

## 5. Shared patterns
**Every data view has four states:** loading (skeleton), empty (what this is, and the action that fills it), error (what failed, retry, request ID), and populated.

**Time:** relative by default ("4 min ago"), absolute with timezone in a tooltip. Timelines show absolute time. Elapsed time is `1h 04m`.

**Live updates:** `LiveIndicator` shows Live, Reconnecting or Polling. New list items arrive behind an "N new" button if the user has scrolled. Never overwrite a field being edited.

**Permissions:** hide actions the role can never do; disable with a tooltip reason those blocked by state ("Assign an IC before resolving").

**Saving:** disable submit and show progress while pending. Optimistic updates only for task status and notification read state.

**AI content:** always wrapped in `AiDraftBanner`, "AI generated — review before use", until a human accepts it.

## 6. Wording
Short, calm, specific and blameless. Buttons name the action: "Declare incident", not "Submit". Errors say what happened and what to do next: "Email could not be sent. Retry, or call the on-call engineer." Describe systems, not people.

## 7. Responsive
Mobile matters most for ack, incident overview, posting an update and task status: these work at 360 px. Tables collapse to cards below `md`. Touch targets are at least 44 px.

## 8. Accessibility (WCAG 2.1 AA)
- Full keyboard use with visible focus; return focus when overlays close.
- Every icon-only button has `aria-label`.
- New critical events are announced through one `aria-live="polite"` region; timers are not announced each second.
- Respect `prefers-reduced-motion`. No flashing for SEV1.
- Charts have a text summary or table alternative.

## 9. Review checklist
- [ ] shadcn/ui components and semantic tokens only
- [ ] All four states built
- [ ] Light, dark, 360 px and 1280 px checked
- [ ] Keyboard-only pass; automated axe check clean
- [ ] Severity and status understood without colour
- [ ] Role and state restrictions reflected in UI **and** enforced on the server
