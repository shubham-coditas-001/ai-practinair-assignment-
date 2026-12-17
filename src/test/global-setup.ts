import { execSync } from "node:child_process";
import "./env";

export default async function setup() {
  // Creates the database if needed and applies migrations.
  execSync("pnpm exec prisma migrate deploy", { stdio: "pipe", env: process.env });
  const { getBoss } = await import("../lib/jobs");
  const boss = await getBoss();
  await boss.stop({ graceful: false });
}
