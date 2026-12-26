import { beforeAll, afterAll, beforeEach, expect, test } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import { attachMatchFeed } from "../src/websocket/matchFeed.js";
import request from "supertest";
import { connectDatabase, disconnectDatabase } from "../src/config/database.js";
import { readEnv } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { User } from "../src/models/User.js";
import { Match } from "../src/models/Match.js";
import { Commentary } from "../src/models/Commentary.js";
import { Ball } from "../src/models/Ball.js";
import { issueToken } from "../src/utils/jwt.js";
import { appendBall, ensureDemoMatch, releaseLease } from "../src/services/matchService.js";
import { createSimulator } from "../src/simulator/simulator.js";

let replica, uri, env, api, admin, fan;
const single = () => ({ batRuns: 1, extras: 0, extraType: "none", isWicket: false });

beforeAll(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1, args: process.platform === "win32" ? [] : ["--nounixsocket"] } });
  uri = replica.getUri("phase3_test");
  env = readEnv({ NODE_ENV: "test", MONGODB_URI: uri, JWT_SECRET: randomBytes(32).toString("hex") });
  await connectDatabase(uri);
  const users = await User.create([
    { email: "admin@example.com", name: "Admin", passwordHash: "test-only", role: "admin" },
    { email: "fan@example.com", name: "Fan", passwordHash: "test-only", role: "fan" }
  ]);
  [admin, fan] = users.map(user => issueToken(user, env));
  api = request(createServer(createApp(env)));
}, 180000);

beforeEach(async () => {
  await Commentary.deleteMany({});
  await Ball.deleteMany({});
  await Match.deleteMany({});
  await ensureDemoMatch(1);
});

afterAll(async () => {
  await disconnectDatabase();
  await replica?.stop();
}, 30000);

test("idempotent initialization never resets sequence or existing settings", async () => {
  await appendBall("demo", { generate: single });
  await Promise.all(Array.from({ length: 8 }, () => ensureDemoMatch(20)));
  expect(await Match.countDocuments()).toBe(1);
  expect(await Match.findOne()).toMatchObject({ lastSeq: 1, oversPerInnings: 1, totalRuns: 1 });
});

test("parallel append requests persist contiguous events and correct scores", async () => {
  await Promise.all(Array.from({ length: 12 }, () => appendBall("demo", { generate: single })));
  const balls = await Ball.find().sort({ seq: 1 }).lean();
  expect(balls.map(ball => ball.seq)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  expect(balls[5]).toMatchObject({ innings: 1, totalRuns: 6, overComplete: true, inningsComplete: true });
  expect(balls[6]).toMatchObject({ innings: 2, target: 7, ball: 1 });
  expect(balls[11]).toMatchObject({ innings: 2, inningsComplete: true });
  expect(await Match.findOne()).toMatchObject({ lastSeq: 12, totalRuns: 6, legalBalls: 6 });
}, 30000);

test("failed delivery rolls back sequence and lease; next valid delivery uses next seq", async () => {
  await expect(appendBall("demo", { owner: "bad", generate: () => ({ ...single(), batRuns: -1 }) })).rejects.toThrow();
  expect(await Ball.countDocuments()).toBe(0);
  expect(await Match.findOne()).toMatchObject({ lastSeq: 0, simulatorOwner: null });
  expect((await appendBall("demo", { owner: "good", generate: single })).ball.seq).toBe(1);
});

test("database lease fences competing workers, including expired owner", async () => {
  const results = await Promise.all(["A","B"].map(owner => appendBall("demo", { owner, generate: single })));
  expect(results.filter(Boolean)).toHaveLength(1);
  const held = await Match.findOne().lean();
  const follower = held.simulatorOwner === "A" ? "B" : "A";
  expect(await appendBall("demo", { owner: follower, generate: single })).toBeNull();
  await Match.updateOne({}, { $set: { simulatorLeaseUntil: new Date(0) } });
  expect((await appendBall("demo", { owner: follower, generate: single })).ball.seq).toBe(2);
  expect(await appendBall("demo", { owner: held.simulatorOwner, generate: single })).toBeNull();
  await releaseLease("demo", held.simulatorOwner);
  expect((await Match.findOne()).simulatorOwner).toBe(follower);
});

test("GET match and paginated replay return committed ordered snapshots", async () => {
  for (let i=0; i<4; i++) await appendBall("demo", { generate: single });
  const list = await api.get("/api/matches").expect(200);
  expect(list.body.matches[0]).toMatchObject({ matchId: "demo", status: "live", lastSeq: 4, overs: "0.4", runRate: 6 });
  expect(list.body.matches[0]).not.toHaveProperty("simulatorOwner");
  const page = await api.get("/api/matches/demo/balls?since=0&limit=2").expect(200);
  expect(page.body.balls.map(ball => ball.seq)).toEqual([1,2]);
  expect(page.body).toMatchObject({ nextSince: 2, lastSeq: 4, hasMore: true });
  const next = await api.get("/api/matches/demo/balls?since=2").expect(200);
  expect(next.body.balls.map(ball => ball.seq)).toEqual([3,4]);
  expect(next.body).toMatchObject({ nextSince: 4, hasMore: false });
  expect(next.body.balls[0]).toHaveProperty("createdAt");
  await api.get("/api/matches/missing/balls").expect(404);
  for (const query of ["since=-1","since=1.2","since=2&since=3","limit=0","limit=1001"]) {
    await api.get("/api/matches/demo/balls?" + query).expect(400);
  }
});

test("replay without a limit returns every committed sequence beyond 1000", async () => {
  const { ball } = await appendBall("demo", { generate: single });
  await Ball.insertMany(Array.from({ length: 1001 }, (_, i) => ({ ...ball, seq: i + 2 })));
  await Match.updateOne({ matchId: "demo" }, { $set: { lastSeq: 1002 } });
  const { body } = await api.get("/api/matches/demo/balls?since=1").expect(200);
  expect(body.balls.map(row => row.seq)).toEqual(Array.from({ length: 1001 }, (_, i) => i + 2));
  expect(body.hasMore).toBe(false);
});

test("admin only simulation commits exactly one delivery", async () => {
  await api.post("/api/matches/demo/simulate").expect(401);
  await api.post("/api/matches/demo/simulate").set("Authorization", "Bearer " + fan).expect(403);
  expect(await Ball.countDocuments()).toBe(0);
  const res = await api.post("/api/matches/demo/simulate").set("Authorization", "Bearer " + admin).expect(200);
  expect(res.body.ball.seq).toBe(1);
  expect(await Ball.countDocuments()).toBe(1);
  await api.post("/api/matches/unknown/simulate").set("Authorization", "Bearer " + admin).expect(404);
});

test("the real feed publishes committed simulator and admin balls, skips aborted writes and replays from MongoDB", async () => {
  const server = createServer(createApp(env));
  const feed = attachMatchFeed(server, { origin: env.CLIENT_ORIGIN });
  const simulator = createSimulator({ intervalMs: 60000, generate: single });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "ws://127.0.0.1:" + server.address().port + "/ws?matchId=demo&since=";
  try {
    const ws = new WebSocket(url + "0");
    const next = async socket => JSON.parse((await once(socket, "message"))[0]);
    expect(await next(ws)).toEqual({ type: "ready", since: 0 });
    const automatic = next(ws);
    await simulator.start();
    expect((await automatic).ball.seq).toBe(1);
    expect(await Ball.exists({ matchId: "demo", seq: 1 })).toBeTruthy();
    await simulator.stop();
    const adminFrame = next(ws);
    await expect(appendBall("demo", { generate: () => ({ ...single(), batRuns: -1 }) })).rejects.toThrow();
    const response = await request(server).post("/api/matches/demo/simulate")
      .set("Authorization", "Bearer " + admin).expect(200);
    expect((await adminFrame).ball).toEqual(response.body.ball);
    const replay = new WebSocket(url + "1");
    expect((await next(replay)).ball).toEqual(response.body.ball);
  } finally {
    await simulator.stop();
    await feed.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test("two simulator instances and repeated starts produce one stream at default cadence; stop and reconnect resume", async () => {
  const errors = [];
  const opts = { oversPerInnings: 1, generate: single, onError: error => errors.push(error) };
  const first = createSimulator(opts), second = createSimulator(opts);
  try {
    await Promise.all([first.start(), first.start(), second.start(), second.start()]);
    await new Promise(resolve => setTimeout(resolve, 5400));
  } finally {
    await Promise.all([first.stop(), second.stop()]);
  }
  const saved = await Ball.find().sort({ seq: 1 }).lean();
  expect(saved.map(ball => ball.seq)).toEqual([1,2,3]);
  for (let i = 1; i < saved.length; i++) expect(saved[i].createdAt - saved[i-1].createdAt).toBeLessThanOrEqual(3000);
  expect(errors).toEqual([]);
  await disconnectDatabase();
  await connectDatabase(uri);
  const restarted = createSimulator(opts);
  try {
    await restarted.start();
    await new Promise(resolve => setTimeout(resolve, 600));
  } finally {
    await restarted.stop();
  }
  expect(await Ball.countDocuments()).toBe(4);
  expect(await Match.findOne()).toMatchObject({ lastSeq: 4, legalBalls: 4, totalRuns: 4 });
}, 20000);
