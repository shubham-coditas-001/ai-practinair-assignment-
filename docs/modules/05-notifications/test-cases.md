# MOD-05 Notifications — test cases

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-5.1-1 | E2E | P0 | A new page appears in the on-call user's bell within 5 s without refresh |
| TC-5.1-2 | E2E | P0 | Opening an item marks it read; "Mark all read" clears the count |
| TC-5.1-3 | Integration | P0 | A user cannot read or mark another user's notifications |
| TC-5.2-1 | Integration | P0 | A page sends one email with severity, service, title and ack link |
| TC-5.2-2 | Integration | P0 | The mail server fails twice, then works: delivered once, 3 attempts recorded |
| TC-5.2-3 | Integration | P0 | All attempts for a page fail: Admins are notified and escalation still runs |
| TC-5.2-4 | Integration | P0 | Running a completed delivery job again sends nothing |
| TC-5.2-5 | Integration | P0 | Turning off email stops update emails but not pages |
| TC-5.3-1 | Integration | P1 | The simulated SMS provider records a delivery and logs no phone number |
| TC-5.4-1 | E2E | P0 | Opening the email link and pressing Acknowledge acks the page without login |
| TC-5.4-2 | Integration | P0 | A GET of the ack link alone changes nothing |
| TC-5.4-3 | Integration | P0 | Altered, expired or other-page tokens are refused |
| TC-5.4-4 | Integration | P0 | A second ack returns 200, names the first person and keeps the original time |
| TC-5.4-5 | E2E | P0 | Escalate from the app pages the next level immediately |
