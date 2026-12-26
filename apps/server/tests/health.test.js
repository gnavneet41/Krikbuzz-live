import { expect, test } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { readEnv } from "../src/config/env.js";

const env = readEnv({});
const api = request(createApp(env));

test("healthy response matches the public contract", async () => {
  await api.get("/api/health").expect(200, { status: "ok" });
});

test("health reports disabled storage explicitly", async () => {
  await api.get("/api/health?details=1").set("Origin", env.CLIENT_ORIGIN)
    .expect("Access-Control-Allow-Origin", env.CLIENT_ORIGIN)
    .expect(200, { status: "ok", database: "disabled" });
});

test("untrusted origins receive no CORS permission", async () => {
  const res = await api.get("/api/health").set("Origin", "https://other.example");
  expect(res.headers["access-control-allow-origin"]).toBeUndefined();
});

test("configured but disconnected storage degrades health", async () => {
  const app = createApp({ ...env, MONGODB_URI: "mongodb://localhost/test" });
  await request(app).get("/api/health").expect(503, {
    status: "degraded", database: "disconnected"
  });
});

test("production requires a database", () => {
  expect(() => readEnv({ NODE_ENV: "production" })).toThrow("MONGODB_URI");
});

test("invalid ports and origins fail validation", () => {
  expect(() => readEnv({ PORT: "70000" })).toThrow("PORT");
  expect(() => readEnv({ CLIENT_ORIGIN: "http://localhost:3000/" })).toThrow("CLIENT_ORIGIN");
});

test("authentication unavailable without configured storage", async () => {
  await api.post("/api/auth/signup").send({
    email: "fan@example.com", name: "Fan", password: "password123"
  }).expect(503, { error: "Database unavailable", code: "DATABASE_UNAVAILABLE" });
});
