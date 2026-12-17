import { USERS } from "@/server/simulator/seed-data";
import { seed } from "@/server/simulator/seed";
import { prisma } from "@/lib/db";

// pnpm db:seed. The logic lives in src/server/simulator/seed.ts so that it can be tested.
async function main() {
  const r = await seed(prisma);
  console.log(`Seed ready: ${r.users} users, ${r.teams} teams, ${r.services} services, ${r.incidents} past incidents (${r.createdIncidents} new).`);
  console.log(`Sign in with SEED_PASSWORD as: ${USERS.map((u) => u.email).join(", ")}`);
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
