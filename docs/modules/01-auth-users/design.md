# MOD-01 Auth & users — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Screens
**Login `/login`** — centred `card`, no app shell: name, email, password, "Sign in". Error in an `alert` above the fields. No role hints or sign-up link.

**Change password** — same card, shown before anything else on first sign-in.

**Users `/admin/users`** — table: name, email, role `badge`, teams, status, last sign-in. Filters: role, team, active. "Add user" opens a `sheet`.

**Profile `/profile`** — `tabs`: Details, Notifications (event-by-channel grid of `switch`), Password.

## Components
`input`, `form`, `select` (role), `command` multi-select (teams), `switch`, `alert-dialog`.

## Behaviour
- Deactivation uses `alert-dialog` and lists schedules left with a gap.
- Password fields support paste, password managers and a show/hide button.
- Page notifications cannot all be turned off by a Responder: the final channel's switch is disabled, with a reason.
- Empty user search: "No users match these filters" with "Clear filters".
