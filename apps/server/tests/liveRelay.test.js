import { EventEmitter } from "node:events";
import { expect, test } from "vitest";
import { createLiveRelay } from "../src/services/liveRelay.js";

test("two instances receive local and Redis events once without echo loops", async () => {
  const bus = new EventEmitter();
  class Connection extends EventEmitter {
    async connect() { this.isOpen = this.isReady = true; }
    duplicate() { return new Connection(); }
    async subscribe(channel, listener) {
      this.remove = () => bus.off(channel, listener);
      bus.on(channel, listener);
    }
    async publish(channel, message) { bus.emit(channel, message); }
    destroy() { this.remove?.(); this.isOpen = this.isReady = false; }
  }
  const a = new EventEmitter();
  const b = new EventEmitter();
  const first = createLiveRelay("redis://localhost", a, () => new Connection());
  const second = createLiveRelay("redis://localhost", b, () => new Connection());
  const seen = [];
  try {
    await Promise.resolve();
    first.events.on("ball", ball => seen.push(["first", ball.seq]));
    second.events.on("ball", ball => seen.push(["second", ball.seq]));
    first.events.on("chat", message => seen.push(["first", message.id]));
    second.events.on("chat", message => seen.push(["second", message.id]));
    a.emit("ball", { matchId: "demo", seq: 42 });
    b.emit("chat", { matchId: "demo", id: "fan-message" });
    expect(seen).toEqual([["first", 42], ["second", 42], ["second", "fan-message"], ["first", "fan-message"]]);
  } finally {
    first.close();
    second.close();
  }
  expect(a.listenerCount("ball")).toBe(0);
  expect(bus.eventNames()).toHaveLength(0);
});
