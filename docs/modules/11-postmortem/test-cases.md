# MOD-11 Postmortem — test cases

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-11.1-1 | Integration | P0 | Resolving a SEV1 creates a Draft owned by the IC |
| TC-11.1-2 | Unit | P0 | Resolved Thursday: due the next Thursday; resolved Saturday: due the next Friday |
| TC-11.1-3 | Integration | P0 | Resolving a SEV3 creates none |
| TC-11.1-4 | Integration | P0 | Resolve, reopen, resolve: still one postmortem |
| TC-11.2-1 | E2E | P0 | All nine sections are present and text survives a reload |
| TC-11.2-2 | Integration | P0 | Publishing with an empty root cause is refused and names the section |
| TC-11.3-1 | Integration | P0 | Timeline, duration, TTA and TTR match the incident |
| TC-11.3-2 | Integration | P0 | After publishing, a later note does not change the document |
| TC-11.4-1 | Integration | P1 | An AI draft is labelled and does not replace human text without confirmation |
| TC-11.5-1 | E2E | P1 | Draft → review → comment → resolve comment → publish |
| TC-11.5-2 | Integration | P1 | A non-owner Responder cannot publish |
| TC-11.6-1 | E2E | P0 | An action item added here appears in its owner's follow-ups, and completing it shows here |
| TC-11.7-1 | Integration | P2 | Export contains every section and action item |
| TC-11.N-1 | E2E | P0 | Two people edit one section: the second sees a conflict and keeps their text |
