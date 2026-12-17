# MOD-05 Notifications — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Screens
**Bell** — `popover` from the top bar, with `scroll-area`. Unread count on the icon (`9+` maximum) and in its `aria-label`. Items: icon, one-line text, relative time, unread dot. Unanswered pages stay pinned on top with an Acknowledge button.

**Ack page `/ack/[token]`** — public, no app shell, works at 360 px. Severity badge, title, service, time since sent, one large **Acknowledge** button.
| State | Message |
|---|---|
| Success | "You acknowledged this page. Open incident" |
| Already done | "Priya acknowledged this at 10:04." |
| Expired | "This link has expired. Sign in to respond." |
| No longer needed | "This alert has resolved. No action needed." |

## Email
- Subject: `[SEV1] payments-api: 5xx error rate > 10%`. Severity first, so it shows in a phone preview.
- One column, system font, one button, plain-text version included. Colours are inlined from the parent tokens because email does not support CSS variables.
- Footer says why it was received and links to preferences, except for pages.

## Behaviour
- A `toast` appears only for pages and role assignments; everything else just raises the count.
- Empty bell: "You're all caught up."
