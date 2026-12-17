# MOD-09 Communication hub — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Screens
**Updates tab** — composer on top, history below.

*Composer:*
1. Audience `toggle-group`: Internal, Stakeholders, Public, with a live "Goes to 24 subscribers"
2. Template `select`, defaulting to the current status
3. `textarea` with preview; unfilled placeholders are highlighted and listed
4. Optional "Also change status to …"
5. "Draft with AI" (only when enabled) and **Publish to stakeholders** — the label follows the audience

*History:* audience badge, status at the time, text, author, time.

**Cadence** — in the header: "Next update in 12 min", becoming "Update overdue by 4 min" with a warning icon.

**Subscribe** — toggle button on incident and service pages: "Subscribe" / "Subscribed".

**Public status `/status`** — no app shell. Overall banner ("All systems operational" / "Some systems are affected"), customer-facing services with health, active incidents with public updates, last 14 days. Must work without JavaScript.

## Behaviour
- Public audience changes the composer border and adds "Visible to anyone on the internet". Publishing publicly uses `alert-dialog` with a preview; other audiences publish directly.
- Switching template asks first if text would be lost. Drafts save locally per incident.
- Starter templates are short: what happens, who is affected, what we are doing, next update.
- Empty: "No updates yet. Let people know you're on it."
