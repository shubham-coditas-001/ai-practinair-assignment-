# MOD-15 Audit — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Audit log `/admin/audit`
- Table: time (absolute), person, action in plain words, entity link. Example: "Asha changed tier of payments-api".
- Filters: person, entity type, date range; all in the URL. Cursor pagination, newest first.
- A row expands (`collapsible`) to show changed fields only:

| Field | Before | After |
|---|---|---|
| tier | high | critical |

## Behaviour
- Read-only: no row menu or selection, so it never looks editable.
- Before and after are labelled columns, not only red and green.
- Deleted or archived entities show their last known name, without a link.
- Service, team and policy pages link to "View history", which opens this page filtered.
- Empty: "No changes match these filters."

## Components
`table`, `collapsible`, `select`, `calendar` range in `popover`, `badge`.
