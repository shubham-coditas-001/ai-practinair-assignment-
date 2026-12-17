# MOD-10 Timeline — test cases

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-10.1-1 | Integration | P0 | A full scripted incident produces exactly the expected events in order |
| TC-10.1-2 | Integration | P0 | Rolling back a change leaves no timeline entry |
| TC-10.1-3 | Unit | P0 | Every event type has a payload schema and a display text |
| TC-10.1-4 | Integration | P0 | 100 repeats of one alert give one collapsed entry with the count |
| TC-10.1-5 | Integration | P0 | After renaming a user, old entries keep the old name |
| TC-10.2-1 | E2E | P0 | A note is added and highlighted; the highlight filter shows it |
| TC-10.2-2 | Integration | P0 | A Viewer cannot add notes or highlight |
| TC-10.2-3 | E2E | P0 | A back-dated note sorts by its time and is marked "added later" |
| TC-10.3-1 | Integration | P0 | Alert at 10:02, declared at 10:09: the first entry is the alert at 10:02 |
| TC-10.4-1 | Integration | P1 | Editing a note twice keeps both earlier versions |
| TC-10.4-2 | Integration | P1 | Deleting an entry, or editing a system entry, fails even by direct SQL delete |
| TC-10.5-1 | Integration | P1 | The Markdown export has all visible entries in order, with UTC times |
