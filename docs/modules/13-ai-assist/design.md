# MOD-13 AI assist — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Where it appears
AI has no page of its own; it sits inside existing ones as a secondary `outline` button with the `sparkles` icon and a text label.

| Place | Control | Result |
|---|---|---|
| Incident overview | "Summarize" | Card above Customer impact, "As of 10:42", Refresh, Dismiss |
| Update composer | "Draft with AI" | Fills the text box |
| Postmortem section | "Draft with AI" | Preview beside the section: Insert, Discard |

## `AiDraftBanner` (shared component)
- Dashed `border`, `sparkles` icon, text: "AI generated — review before use".
- Cited entries appear as small links that jump to the timeline.
- If shortened: "Based on highlights and recent events only."
- In the composer, the banner stays until the user edits or ticks "I have reviewed this". Publish is disabled until then.

## Behaviour
- Stream text as it arrives, with Stop. Announce only completion to screen readers.
- Never generate automatically on page load: it costs money and distracts.
- If the box already has text, offer Replace or Insert below.
- Failure: "Couldn't create a draft. You can write it yourself or try again." Nothing else on the page is blocked.
- No chat bubbles, avatar or personality. It is a drafting tool.
