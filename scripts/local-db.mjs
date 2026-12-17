// Runs a private PostgreSQL for development on machines without Docker.
// Usage: node scripts/local-db.mjs [start|stop]. Needs the PostgreSQL binaries (PG_BIN, or PATH).
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const win = process.platform === "win32";
const root = "C:/Program Files/PostgreSQL";
const bin =
  process.env.PG_BIN ??
  (win && existsSync(root) ? path.join(root, readdirSync(root).sort().at(-1), "bin") : "");
const exe = (name) => (bin ? path.join(bin, win ? `${name}.exe` : name) : name);
const data = path.resolve(process.env.PG_DATA ?? ".local/pgdata");
const port = process.env.PG_PORT ?? "5433";

if (process.argv[2] === "stop") {
  execFileSync(exe("pg_ctl"), ["-D", data, "-m", "fast", "stop"], { stdio: "inherit" });
  process.exit(0);
}
if (!existsSync(data)) {
  // "trust" is safe here only because the server listens on localhost and holds demo data.
  execFileSync(exe("initdb"), ["-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], {
    stdio: "ignore",
  });
}
const running = spawnSync(exe("pg_ctl"), ["-D", data, "status"]).status === 0;
if (!running) {
  execFileSync(
    exe("pg_ctl"),
    ["-D", data, "-l", `${data}.log`, "-o", `-p ${port} -h 127.0.0.1 -c max_connections=300`, "-w", "start"],
    { stdio: "ignore" },
  );
}
console.log(`PostgreSQL is running on 127.0.0.1:${port}`);
