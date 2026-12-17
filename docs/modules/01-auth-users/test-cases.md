# MOD-01 Auth & users — test cases

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-1.1-1 | E2E | P0 | Given an active user, when they sign in with correct details, then they reach Home |
| TC-1.1-2 | Integration | P0 | Wrong password and unknown email return the same error |
| TC-1.1-3 | Integration | P0 | After creating a user, `password_hash` is a bcrypt hash and no API returns it |
| TC-1.1-4 | Integration | P0 | After 5 failures, a correct password is refused until 15 minutes pass |
| TC-1.1-5 | E2E | P0 | A signed-out visitor opening an incident goes to login, then back to that incident |
| TC-1.2-1 | Integration | P0 | Every mutation called directly as a Viewer is refused with 403 and changes nothing |
| TC-1.2-2 | Unit | P0 | `can()` matches every cell of the permission matrix |
| TC-1.2-3 | E2E | P0 | A Responder opening `/admin` sees "not permitted" |
| TC-1.3-1 | E2E | P0 | Admin creates a user and assigns a team; that user signs in and must change password |
| TC-1.3-2 | Integration | P0 | A deactivated user with a live session is refused on the next request |
| TC-1.3-3 | Integration | P0 | Deactivating or demoting the last Admin fails |
| TC-1.3-4 | Integration | P0 | Creating `A@x.com` when `a@x.com` exists fails with a field error |
| TC-1.4-1 | E2E | P1 | Changing timezone changes displayed times, not stored ones |
| TC-1.4-2 | Integration | P1 | A user cannot edit another user's profile |
| TC-1.5-1 | Integration | P2 | OAuth with an unknown email is refused and creates no user |
