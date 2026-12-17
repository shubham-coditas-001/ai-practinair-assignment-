# MOD-15 Audit — test cases

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-15.1-1 | Integration | P1 | Changing a service tier records actor, old value, new value and time |
| TC-15.1-2 | Integration | P1 | Every Admin mutation listed in the spec writes exactly one entry |
| TC-15.1-3 | Integration | P1 | Setting a password or creating a key stores no secret or hash |
| TC-15.1-4 | Integration | P1 | A failed change leaves no entry |
| TC-15.1-5 | Integration | P1 | Saving without changes leaves no entry |
| TC-15.1-6 | Integration | P1 | Updating or deleting an entry fails, even by direct SQL |
| TC-15.1-7 | E2E | P1 | Admin filters by person and entity; a Responder is refused |
