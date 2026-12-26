import { EventEmitter, once } from "node:events";
import { createServer } from "node:http";
import { WebSocket } from "ws";
import { afterEach, expect, test, vi } from "vitest";
import { attachMatchFeed } from "../src/websocket/matchFeed.js";

const origin = "http://localhost:3000";
const path = "/ws?matchId=demo&since=";
let server, feed;

async function setup(options = {}) {
  const events = new EventEmitter();
  const ball = seq => ({ matchId: "demo", seq });
  const store = {
    watermark: vi.fn(async () => 0),
    page: vi.fn(async (_id, since, through) =>
      Array.from({ length: Math.min(2, through - since) }, (_, i) => ball(since + i + 1)))
  };
  server = createServer();
  feed = attachMatchFeed(server, { origin, store, events, ...options });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "ws://127.0.0.1:" + server.address().port;
  function client(since = 0, options) {
    const ws = new WebSocket(base + path + since, { origin, ...options });
    const frames = [];
    ws.on("message", data => frames.push(JSON.parse(data)));
    return { ws, frames, sequences: () => frames.filter(f => f.type === "ball").map(f => f.seq),
      ready: () => vi.waitFor(() => expect(frames.some(f => f.type === "ready")).toBe(true)) };
  }
  return { client, base, store, events, publish: seq => events.emit("ball", ball(seq)) };
}

afterEach(async () => {
  await feed?.close();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
});

test("a commit during the watermark read and another during paged replay reach the live client once", async () => {
  const { client, store, publish } = await setup();
  let resolveMark;
  store.watermark.mockImplementationOnce(() => new Promise(resolve => { resolveMark = resolve; }));
  store.page.mockImplementationOnce(async () => {
    publish(5);
    return [{ matchId: "demo", seq: 1 }, { matchId: "demo", seq: 2 }];
  });
  const peer = client();
  await vi.waitFor(() => expect(resolveMark).toBeTypeOf("function"));
  publish(4);
  resolveMark(3);
  await peer.ready();
  publish(4);
  publish(6);
  await vi.waitFor(() => expect(peer.sequences()).toEqual([1,2,3,4,5,6]));
});

test("live gaps recover in order and a reconnect replays only later deliveries", async () => {
  const { client, store, publish } = await setup();
  const first = client();
  await first.ready();
  publish(3);
  publish(1);
  publish(2);
  await vi.waitFor(() => expect(first.sequences()).toEqual([1,2,3]));
  first.ws.close();
  await once(first.ws, "close");
  store.watermark.mockResolvedValue(6);
  const second = client(3);
  await second.ready();
  expect(second.sequences()).toEqual([4,5,6]);
});

test("50 connected clients receive the same ordered stream", async () => {
  const { client, publish } = await setup();
  const peers = Array.from({ length: 50 }, () => client());
  await Promise.all(peers.map(peer => peer.ready()));
  publish(1); publish(2); publish(2);
  await vi.waitFor(() => {
    for (const peer of peers) expect(peer.sequences()).toEqual([1,2]);
  });
});

test("open sockets receive balls committed by another process without reconnecting", async () => {
  const { client, store, publish } = await setup({ reconcileMs: 25 });
  const peers = [client(), client()];
  await Promise.all(peers.map(peer => peer.ready()));
  store.watermark.mockResolvedValue(3);
  await vi.waitFor(() => {
    for (const peer of peers) expect(peer.sequences()).toEqual([1, 2, 3]);
  });
  publish(3);
  publish(4);
  store.watermark.mockResolvedValue(4);
  await vi.waitFor(() => {
    for (const peer of peers) expect(peer.sequences()).toEqual([1, 2, 3, 4]);
  });
});

test("rejects invalid paths, origins, ids and cursors", async () => {
  const { base, client } = await setup();
  for (const [target, requestOrigin, status] of [
    ["/other", origin, 404], [path + "0", "https://elsewhere.example", 403],
    ["/ws?since=0", origin, 400], ["/ws?matchId=x&since=0", origin, 400],
    ["/ws?matchId=demo", origin, 400], [path + "-1", origin, 400],
    [path + "1.2", origin, 400], [path + "0&since=1", origin, 400],
    [path + "9007199254740992", origin, 400]
  ]) {
    const ws = new WebSocket(base + target, { origin: requestOrigin });
    const [error] = await once(ws, "error");
    expect(error.message).toContain(String(status));
  }
  expect((await once(client(1).ws, "close"))[0]).toBe(4009);
});

test("heartbeat terminates a silent client and shutdown releases healthy connections and subscriptions", async () => {
  const { client, publish, events } = await setup({ heartbeatMs: 80 });
  const healthy = client(), silent = client(0, { autoPong: false });
  expect((await once(silent.ws, "close"))[0]).toBe(1006);
  publish(1);
  await vi.waitFor(() => expect(healthy.sequences()).toEqual([1]));
  const closed = once(healthy.ws, "close");
  await feed.close();
  expect((await closed)[0]).toBe(1001);
  expect(events.listenerCount("ball")).toBe(0);
  expect(server.listenerCount("upgrade")).toBe(0);
});

test("outbound buffer budget closes an overloaded connection", async () => {
  const { client, events } = await setup({ maxBufferedBytes: 80 });
  const peer = client();
  await peer.ready();
  const closed = once(peer.ws, "close");
  events.emit("ball", { matchId: "demo", seq: 1, detail: "x".repeat(100) });
  expect((await closed)[0]).toBe(1013);
});
