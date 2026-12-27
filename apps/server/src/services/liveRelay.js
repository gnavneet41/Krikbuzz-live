import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import { createClient } from "redis";

const channel = "krikbuzz:live:v1";
const kinds = ["ball", "chat", "leaderboard", "commentary"];

export function createLiveRelay(url, local, createConnection = createClient) {
  const events = new EventEmitter();
  const instance = randomUUID();
  const publisher = createConnection({ url, disableOfflineQueue: true, commandsQueueMaxLength: 100 });
  const subscriber = publisher.duplicate();
  let reported = false;
  for (const client of [publisher, subscriber]) client.on("error", () => {
    if (!reported) console.warn("Redis relay unavailable. Using local delivery and MongoDB replay.");
    reported = true;
  });
  const listeners = new Map(kinds.map(kind => [kind, data => {
    events.emit(kind, data);
    if (publisher.isReady) {
      void publisher.publish(channel, JSON.stringify({ instance, kind, data })).catch(() => {});
    }
  }]));
  for (const [kind, listener] of listeners) local.on(kind, listener);

  const receive = message => {
    let packet;
    try { packet = JSON.parse(message); } catch { return; }
    if (packet?.instance !== instance && kinds.includes(packet?.kind) && packet.data?.matchId) {
      events.emit(packet.kind, packet.data);
    }
  };
  const reportFailure = () => {
    if (!reported) console.warn("Unable to start the Redis relay.");
    reported = true;
  };
  void publisher.connect().catch(reportFailure);
  void subscriber.connect().then(() => subscriber.subscribe(channel, receive)).catch(reportFailure);
  return {
    events,
    close() {
      for (const [kind, listener] of listeners) local.off(kind, listener);
      for (const client of [subscriber, publisher]) if (client.isOpen) client.destroy();
    }
  };
}
