import { expect, test } from "@playwright/test";
import { db, quiet, send, signedIn } from "./helpers";

// The MVP acceptance scenario, requirement.md section 11.2.
test("an incident from first alert to metrics", async ({ browser, request }) => {
  await quiet();
  const run = Date.now();
  const occurredAt = new Date(run - 2 * 60_000).toISOString();
  const alert = {
    service_key: "payments-api", severity: "critical", title: `5xx error rate ${run}`, description: "Error rate 14%",
    fingerprint: `payments-5xx-${run}`, occurred_at: occurredAt, status: "firing",
  };

  // 11 (part): a bad key is refused.
  expect((await send(request, "alerts", alert, "wrong-key")).status()).toBe(401);

  // 1: a critical alert declares a SEV1 that starts at the alert time.
  expect((await send(request, "events/deploy", { service_key: "payments-api", version: `v${run}`, author: "dkumar", deployed_at: new Date(run - 10 * 60_000).toISOString() })).ok()).toBe(true);
  const first = await (await send(request, "alerts", alert)).json();
  const incident = await db.incident.findUniqueOrThrow({ where: { id: first.incident_id } });
  expect([incident.severity, incident.startedAt.toISOString()]).toEqual(["SEV1", occurredAt]);

  // 2: the same alert again only raises the count.
  expect((await (await send(request, "alerts", alert)).json()).deduplicated).toBe(true);
  expect((await db.alert.findUniqueOrThrow({ where: { id: first.alert_id } })).count).toBe(2);

  // 3: an alert on a dependent service joins the incident.
  const related = await (await send(request, "alerts", { ...alert, service_key: "checkout-web", severity: "high", title: `Checkout slow ${run}`, fingerprint: `checkout-${run}` })).json();
  expect(related.incident_id).toBe(incident.id);

  // 4: in-app and email page; unanswered, it reaches level 2 through the running worker.
  const pages = () => db.page.findMany({ where: { OR: [{ incidentId: incident.id }, { alertId: first.alert_id }] }, orderBy: { level: "asc" }, include: { user: true } });
  expect(await pages()).toHaveLength(1);
  const level1 = (await pages())[0]!;
  await expect
    .poll(() => db.notificationDelivery.count({ where: { channel: "email", status: "sent", notification: { userId: level1.userId, type: "page", createdAt: { gte: new Date(run) } } } }), { timeout: 20_000 })
    .toBe(1);
  await db.page.update({ where: { id: level1.id }, data: { escalateAt: new Date() } });
  await expect.poll(async () => (await pages()).map((p) => [p.level, p.status]), { timeout: 80_000 }).toEqual([[1, "escalated"], [2, "sent"]]);

  // 5: the paged person acknowledges in the app and becomes IC.
  const onCall = (await pages())[1]!.user;
  const ic = await signedIn(browser, onCall.email);
  await ic.getByRole("button", { name: "Acknowledge" }).first().click();
  await expect.poll(async () => (await db.incident.findUniqueOrThrow({ where: { id: incident.id } })).acknowledgedAt).not.toBeNull();
  const url = `/incidents/${incident.number}`;
  await ic.goto(url);
  await expect(ic.getByLabel("Incident summary")).toContainText(onCall.name);
  await ic.getByRole("button", { name: "Assign Comms Lead" }).click();
  await ic.getByRole("dialog").getByRole("combobox").click();
  await ic.getByRole("option").first().click();
  await ic.getByRole("dialog").getByRole("button", { name: "Assign" }).click();
  await expect.poll(() => db.incidentRole.count({ where: { incidentId: incident.id, role: "COMMS" } })).toBe(1);

  // 6: services, alerts, deploy and runbook are shown, and a Viewer sees changes without refreshing.
  await expect(ic.getByText(`v${run}`).first()).toBeVisible();
  await expect(ic.getByText(`Checkout slow ${run}`).first()).toBeVisible();
  await expect(ic.getByRole("link", { name: /runbook/i }).first()).toBeVisible();
  const viewer = await signedIn(browser, "viewer@example.com");
  await viewer.goto(url);
  await viewer.getByRole("button", { name: "Subscribe" }).click();
  await expect(viewer.getByRole("button", { name: "Subscribed" })).toBeVisible();

  // 7: a task and a decision, both on the timeline.
  await ic.goto(`${url}/tasks`);
  await ic.getByLabel("New task").fill(`Roll back ${run}`);
  await ic.getByLabel("New task").press("Enter");
  await expect(ic.getByText(`Roll back ${run}`).first()).toBeVisible();
  await expect(viewer.getByText(`Roll back ${run}`).first()).toBeVisible({ timeout: 8_000 });
  await ic.getByRole("button", { name: "Log decision" }).click();
  await ic.getByLabel("What was decided?").fill(`Use the old version ${run}`);
  await ic.getByLabel("Why?").fill("Errors began after the deploy");
  await ic.getByRole("dialog").getByRole("button", { name: "Log decision" }).click();
  await ic.goto(`${url}/timeline`);
  await expect(ic.getByText(`Roll back ${run}`).first()).toBeVisible();
  await expect(ic.getByText(`Use the old version ${run}`).first()).toBeVisible();

  // 8: an update from a template reaches the subscriber; an overdue one causes one reminder.
  await ic.goto(`${url}/updates`);
  const body = ic.getByLabel("Update", { exact: true });
  await body.fill((await body.inputValue()).replace(/\{\{\w+\}\}/g, "checkout") + ` Ref ${run}`);
  await ic.getByRole("button", { name: "Publish to stakeholders" }).click();
  await expect.poll(() => db.notification.count({ where: { type: "update.published", user: { email: "viewer@example.com" }, createdAt: { gte: new Date(run) } } })).toBe(1);
  await db.incident.update({ where: { id: incident.id }, data: { nextUpdateDueAt: new Date(Date.now() - 1000) } });
  await expect.poll(() => db.timelineEvent.count({ where: { incidentId: incident.id, type: "update.overdue" } }), { timeout: 80_000 }).toBe(1);

  // 11: a Viewer has no change controls.
  await expect(viewer.getByRole("button", { name: "Change status" })).toHaveCount(0);

  // 9: resolving creates a pre-filled postmortem that tracks follow-ups.
  await ic.goto(url);
  await ic.getByRole("button", { name: "Change status" }).click();
  await ic.getByRole("menuitem", { name: /resolve/i }).click();
  await ic.getByLabel("Resolution summary").fill("Rolled back the deploy");
  await ic.getByRole("dialog").getByRole("button", { name: "Resolve" }).click();
  await expect.poll(() => db.postmortem.count({ where: { incidentId: incident.id } })).toBe(1);
  await ic.goto(`${url}/postmortem`);
  await expect(ic.getByText(/root cause/i).first()).toBeVisible();
  await ic.getByLabel("New follow-up").fill(`Add a canary ${run}`);
  await ic.getByLabel("Due date").fill("2027-01-15");
  await ic.getByLabel("New follow-up").press("Enter");
  await expect.poll(() => db.task.count({ where: { incidentId: incident.id, isFollowUp: true } })).toBe(1);

  // 10: metrics.
  await ic.goto("/metrics");
  for (const name of ["MTTD", "MTTA", "MTTR"]) await expect(ic.getByText(name).first()).toBeVisible();
});
