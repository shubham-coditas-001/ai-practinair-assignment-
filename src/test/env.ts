// Each parallel workstream can use its own database through TEST_DB.
const url = `postgresql://postgres@127.0.0.1:5433/${process.env.TEST_DB ?? "incidenthub_test"}?connection_limit=25`;
Object.assign(process.env, {
  DATABASE_URL: url, DATABASE_DIRECT_URL: url.split("?")[0],
  AUTH_SECRET: "test-auth-secret-test-auth-secret-00", ACK_TOKEN_SECRET: "test-ack-secret-test-ack-secret-0000",
  APP_URL: "http://localhost:3000", EMAIL_PROVIDER: "log", LOG_LEVEL: "silent", AI_ENABLED: "false", SIMULATOR_ENABLED: "true",
});
export {};
