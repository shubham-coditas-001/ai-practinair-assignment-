import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signedIn } from "./helpers";

const PATHS = [
  "/", "/alerts", "/incidents", "/incidents/1", "/incidents/1/timeline", "/incidents/1/tasks", "/incidents/1/updates", "/tasks", "/postmortems",
  "/services", "/services/payments-api", "/teams", "/oncall", "/metrics", "/profile", "/admin/users", "/admin/escalation",
  "/admin/integrations", "/admin/triage", "/admin/simulator", "/admin/audit", "/status",
];

test("every main page renders for an Admin without errors or serious accessibility problems", async ({ browser }) => {
  const page = await signedIn(browser, "admin@example.com");
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`${page.url()} ${e.message}`));
  for (const path of PATHS) {
    const res = await page.goto(path);
    await page.waitForTimeout(400);
    if (res!.status() !== 200) problems.push(`${path}: HTTP ${res!.status()}`);
    if (await page.getByText(/could not be loaded|application error/i).count()) problems.push(`${path}: error state`);
    const { violations } = await new AxeBuilder({ page }).analyze();
    for (const v of violations.filter((x) => x.impact === "serious" || x.impact === "critical"))
      problems.push(`${path}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target).join(" | ")}`);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (wide > 1) problems.push(`${path}: page is ${wide}px too wide`);
    await page.screenshot({ path: `test-results/shots/${path.replace(/\W+/g, "_") || "home"}.png` });
  }
  expect(problems).toEqual([]);
});

test("signed-out visitors are sent to login and return to the page they wanted", async ({ page }) => {
  await page.goto("/incidents/1");
  await expect(page).toHaveURL(/login/);
  await page.getByLabel("Email").fill("viewer@example.com");
  await page.getByLabel("Password", { exact: true }).fill(process.env.SEED_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/incidents\/1$/);
  await page.goto("/admin/users");
  await expect(page.getByText("Not permitted")).toBeVisible();
});
