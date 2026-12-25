import { beforeAll, afterAll, describe, expect, test } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.js";
import { readEnv } from "../src/config/env.js";
import { connectDatabase, disconnectDatabase } from "../src/config/database.js";
import { User } from "../src/models/User.js";
import { Match } from "../src/models/Match.js";
import { Ball } from "../src/models/Ball.js";
import { Prediction } from "../src/models/Prediction.js";
import { ChatMessage } from "../src/models/ChatMessage.js";
import { Commentary } from "../src/models/Commentary.js";
import { RegistrationState } from "../src/models/RegistrationState.js";

let replica, api, env, admin, fan;
const adminEmail = "admin@example.com";
const bootstrap = randomBytes(32).toString("hex");
const secret = randomBytes(32).toString("hex");
const registration = (email, name = "Fan", password = "password123") => ({ email, name, password });

beforeAll(async () => {
  replica = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger", args: process.platform === "win32" ? [] : ["--nounixsocket"] }
  });
  env = readEnv({
    NODE_ENV: "test", MONGODB_URI: replica.getUri("krikbuzz_test"),
    JWT_SECRET: secret, BCRYPT_ROUNDS: "10", ADMIN_BOOTSTRAP_ENABLED: "true",
    ADMIN_BOOTSTRAP_EMAIL: adminEmail, ADMIN_BOOTSTRAP_TOKEN: bootstrap
  });
  await connectDatabase(env.MONGODB_URI);
  api = request(createApp(env));
}, 180000);

afterAll(async () => {
  await disconnectDatabase();
  await replica?.stop();
}, 30000);

describe.sequential("authentication and bootstrap", () => {
  test("first signup rejects unknown email or missing token without consuming bootstrap", async () => {
    await api.post("/api/auth/signup").send(registration("intruder@example.com")).expect(403);
    await api.post("/api/auth/signup").send(registration(adminEmail)).expect(403);
    expect(await User.countDocuments()).toBe(0);
    expect((await RegistrationState.findById("signup")).count).toBe(0);
  });
  test("concurrent authorized bootstrap signups create one admin only", async () => {
    const signup = () => api.post("/api/auth/signup")
      .set("X-Admin-Bootstrap-Token", bootstrap).send(registration(adminEmail, "Admin"));
    const results = await Promise.all([signup(), signup()]);
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    admin = results.find(r => r.status === 201).body;
    expect(admin.user.role).toBe("admin");
    expect(Object.keys(admin).sort()).toEqual(["token", "user"]);
    expect(Object.keys(admin.user).sort()).toEqual(["email", "id", "name", "role"]);
    expect(await User.countDocuments({ role: "admin" })).toBe(1);
    expect((await RegistrationState.findById("signup")).count).toBe(1);
  });
  test("subsequent signup is fan even with bootstrap header; normalizes email", async () => {
    const result = await api.post("/api/auth/signup").set("X-Admin-Bootstrap-Token", bootstrap)
      .send(registration(" FAN@EXAMPLE.COM ")).expect(201);
    fan = result.body;
    expect(fan.user.email).toBe("fan@example.com");
    expect(fan.user.role).toBe("fan");
    const stored = await User.findById(fan.user.id).select("+passwordHash");
    expect(stored.passwordHash).not.toBe("password123");
    expect(await bcrypt.compare("password123", stored.passwordHash)).toBe(true);
    expect(stored.toJSON().passwordHash).toBeUndefined();
    expect((await User.findById(fan.user.id)).passwordHash).toBeUndefined();
  });
  test("concurrent duplicate email creates only one account", async () => {
    const results = await Promise.all(["race@example.com", "RACE@example.com"].map(email =>
      api.post("/api/auth/signup").send(registration(email))));
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    expect(await User.countDocuments({ email: "race@example.com" })).toBe(1);
  });
  test("rejects duplicate and invalid, overlong or forged role input", async () => {
    await api.post("/api/auth/signup").send(registration("FAN@example.com")).expect(409);
    for (const body of [
      registration("bad-email"), registration("a@example.com", "", "short"),
      registration("a@example.com", "Fan", "😀".repeat(19)),
      { ...registration("a@example.com"), role: "admin" },
      { email: { $ne: "" }, password: "password123", name: "Fan" }
    ]) await api.post("/api/auth/signup").send(body).expect(400);
    await api.post("/api/auth/signup").set("Content-Type", "application/json").send("{").expect(400);
  });
  test("successful login exact response and generic failures", async () => {
    const good = await api.post("/api/auth/login").send({ email: "FAN@example.com", password: "password123" }).expect(200);
    expect(good.body.user).toEqual(fan.user);
    expect(Object.keys(good.body).sort()).toEqual(["token", "user"]);
    const wrong = await api.post("/api/auth/login").send({ email: fan.user.email, password: "incorrect123" }).expect(401);
    const missing = await api.post("/api/auth/login").send({ email: "missing@example.com", password: "incorrect123" }).expect(401);
    expect(wrong.body).toEqual(missing.body);
  });
  test("token verification and admin authorization", async () => {
    await api.get("/api/auth/me").expect(401);
    await api.get("/api/auth/admin-check").expect(401);
    await api.get("/api/auth/me").set("Authorization", "Bearer " + fan.token).expect(200, { user: fan.user });
    await api.get("/api/auth/admin-check").set("Authorization", "Bearer " + fan.token).expect(403);
    await api.get("/api/auth/admin-check").set("Authorization", "Bearer " + admin.token).expect(200);
    const invalid = [
      fan.token.slice(0, -10) + "invalid",
      jwt.sign({}, secret, { subject: fan.user.id, issuer: "krikbuzz-live", audience: "krikbuzz-web", expiresIn: -1 }),
      jwt.sign({}, secret, { subject: fan.user.id, issuer: "bad", audience: "krikbuzz-web", expiresIn: 100 }),
      jwt.sign({}, secret, { subject: fan.user.id, issuer: "krikbuzz-live", audience: "bad", expiresIn: 100 }),
      jwt.sign({}, secret, { algorithm: "HS384", subject: fan.user.id, issuer: "krikbuzz-live", audience: "krikbuzz-web", expiresIn: 100 })
    ];
    for (const token of invalid) await api.get("/api/auth/me").set("Authorization", "Bearer " + token).expect(401);
  });
  test("authorization uses current database role and deleted accounts lose access", async () => {
    await User.updateOne({ _id: admin.user.id }, { role: "fan" });
    await api.get("/api/auth/admin-check").set("Authorization", "Bearer " + admin.token).expect(403);
    await User.deleteOne({ _id: admin.user.id });
    await api.get("/api/auth/me").set("Authorization", "Bearer " + admin.token).expect(401);
    const replacement = await api.post("/api/auth/signup").set("X-Admin-Bootstrap-Token", bootstrap)
      .send(registration(adminEmail)).expect(201);
    expect(replacement.body.user.role).toBe("fan");
  });
  test("disabled bootstrap never grants admin", async () => {
    await User.deleteMany({});
    await RegistrationState.updateOne({ _id: "signup" }, { count: 0 });
    const disabled = request(createApp({ ...env, ADMIN_BOOTSTRAP_ENABLED: false }));
    const result = await disabled.post("/api/auth/signup").send(registration("normal@example.com")).expect(201);
    expect(result.body.user.role).toBe("fan");
    // Enabling bootstrap later cannot promote another user.
    const late = await api.post("/api/auth/signup").set("X-Admin-Bootstrap-Token", bootstrap)
      .send(registration(adminEmail)).expect(201);
    expect(late.body.user.role).toBe("fan");
  });
  test("rate limits repeated login attempts", async () => {
    const limited = request(createApp(env));
    for (let i = 0; i < 30; i++) await limited.post("/api/auth/login").send({}).expect(400);
    await limited.post("/api/auth/login").send({}).expect(429);
  });
});

test("configuration validates JWT and bootstrap credentials", () => {
  expect(() => readEnv({ MONGODB_URI: "mongodb://localhost/test" })).toThrow("JWT_SECRET");
  expect(() => readEnv({ ADMIN_BOOTSTRAP_ENABLED: "true" })).toThrow("bootstrap");
});

test("six domain models persist data and enforce key constraints", async () => {
  const userId = new mongoose.Types.ObjectId();
  await Match.create({ matchId: "demo" });
  await expect(Match.create({ matchId: "demo" })).rejects.toMatchObject({ code: 11000 });
  const ball = { matchId: "demo", seq: 1, innings: 1, over: 1, ball: 1, batRuns: 0, extras: 1,
    runs: 1, extraType: "wide", isLegal: false, isWicket: false,
    totalRuns: 1, wickets: 0, legalBalls: 0 };
  await Ball.create(ball);
  await expect(Ball.create(ball)).rejects.toMatchObject({ code: 11000 });
  await expect(Ball.create({ ...ball, seq: 2, isLegal: true })).rejects.toThrow();
  const prediction = { matchId: "demo", userId, innings: 1, over: 1, bucket: "0-5" };
  await Prediction.create(prediction);
  await expect(Prediction.create(prediction)).rejects.toMatchObject({ code: 11000 });
  await ChatMessage.create({ matchId: "demo", userId, message: "Hello!", name: "Fan", approved: true });
  await expect(ChatMessage.create({ matchId: "demo", userId, message: " " })).rejects.toThrow();
  await Commentary.create({ matchId: "demo", seq: 1 });
  await expect(Commentary.create({ matchId: "demo", seq: 1 })).rejects.toMatchObject({ code: 11000 });
  await expect(Commentary.create({ matchId: "demo", seq: 2, status: "ready" })).rejects.toThrow();
});
