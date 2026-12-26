import { WebSocket, WebSocketServer } from "ws";
import { Match } from "../models/Match.js";
import { Ball } from "../models/Ball.js";
import { deliveryEvents, DEMO_MATCH_ID, serializeBall } from "../services/matchService.js";

const history = {
  async watermark(matchId) {
    const match = await Match.findOne({ matchId }, "lastSeq").lean();
    return match?.lastSeq;
  },
  async page(matchId, since, through) {
    const rows = await Ball.find({ matchId, seq: { $gt: since, $lte: through } })
      .sort({ seq: 1 }).limit(64).lean();
    return rows.map(serializeBall);
  }
};

export function attachMatchFeed(server, { origin, events = deliveryEvents, store = history,
  heartbeatMs = 30000, reconcileMs = 3000, maxBufferedBytes = 256 * 1024 }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
  const clients = new Map();
  let closing;
  let reconciling = false;

  function send(client, frame) {
    const { ws } = client;
    if (ws.readyState !== WebSocket.OPEN) return false;
    const data = JSON.stringify(frame);
    if (ws.bufferedAmount + Buffer.byteLength(data) > maxBufferedBytes) {
      ws.close(1013, "Slow consumer");
      return false;
    }
    ws.send(data, error => { if (error) ws.terminate(); });
    return true;
  }

  function deliver(client, ball) {
    if (!send(client, { type: "ball", seq: ball.seq, ball })) return false;
    client.cursor = ball.seq;
    return true;
  }

  async function catchUp(client, initial) {
    client.buffering = true;
    try {
      if (initial) {
        const mark = await store.watermark(client.matchId);
        if (mark == null || client.cursor > mark) {
          client.ws.close(4009, "Reload match snapshot");
          return;
        }
        client.through = Math.max(client.through, mark);
      }
      while (client.ws.readyState === WebSocket.OPEN && client.cursor < client.through) {
        const page = await store.page(client.matchId, client.cursor, client.through);
        if (!page.length) throw new Error("Missing history");
        for (const ball of page) {
          if (ball.seq !== client.cursor + 1) throw new Error("Noncontiguous history");
          if (!deliver(client, ball)) return;
        }
      }
      // No await between the last watermark check and switching to live mode.
      client.buffering = false;
      if (initial) send(client, { type: "ready", since: client.cursor });
    } catch {
      client.ws.close(1011, "Replay unavailable");
    }
  }

  function publish(ball) {
    for (const client of clients.values()) {
      if (client.matchId !== ball.matchId || ball.seq <= client.cursor) continue;
      client.through = Math.max(client.through, ball.seq);
      if (client.buffering) continue;
      if (ball.seq === client.cursor + 1) deliver(client, ball);
      else void catchUp(client, false);
    }
  }

  // Delivery events are process-local. Another process can hold the simulator
  // lease while this server has viewers, so check the committed watermark once
  // per tick for all connected viewers of the demo.
  async function reconcile() {
    if (reconciling || closing || !clients.size) return;
    reconciling = true;
    try {
      const mark = await store.watermark(DEMO_MATCH_ID);
      if (closing || mark == null) return;
      for (const client of clients.values()) {
        if (mark <= client.cursor || client.ws.readyState !== WebSocket.OPEN) continue;
        client.through = Math.max(client.through, mark);
        if (!client.buffering) void catchUp(client, false);
      }
    } catch {
      // Retry on the next tick. Live events can still arrive in the meantime.
    } finally {
      reconciling = false;
    }
  }

  function upgrade(req, socket, head) {
    let url;
    try { url = new URL(req.url, "http://localhost"); } catch { /* Reject below. */ }
    const query = url?.searchParams;
    const matchId = query?.get("matchId");
    const rawSince = query?.get("since");
    let failure;
    if (url?.pathname !== "/ws") failure = "404 Not Found";
    else if (req.headers.origin !== undefined && req.headers.origin !== origin) failure = "403 Forbidden";
    else if (matchId !== DEMO_MATCH_ID || query.getAll("matchId").length !== 1 ||
      query.getAll("since").length !== 1 || !/^\d+$/.test(rawSince) ||
      !Number.isSafeInteger(Number(rawSince))) failure = "400 Bad Request";
    if (failure) {
      socket.on("error", () => socket.destroy());
      socket.end("HTTP/1.1 " + failure + "\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, ws => {
      const cursor = Number(rawSince);
      const client = { ws, matchId, cursor, through: cursor, buffering: true, alive: true };
      clients.set(ws, client);
      ws.on("pong", () => { client.alive = true; });
      ws.on("error", () => ws.terminate());
      ws.on("close", () => clients.delete(ws));
      ws.on("message", () => ws.close(1008, "Read-only feed"));
      void catchUp(client, true);
    });
  }

  events.on("ball", publish);
  function publishLeaderboard(board) {
    for (const client of clients.values()) {
      if (client.matchId === board.matchId) send(client, { type: "leaderboard", ...board });
    }
  }
  events.on("leaderboard", publishLeaderboard);
  function publishChat(message) {
    for (const client of clients.values()) {
      if (client.matchId === message.matchId) send(client, { type: "chat", message });
    }
  }
  events.on("chat", publishChat);
  function publishCommentary(line) {
    for (const client of clients.values()) {
      if (client.matchId === line.matchId) send(client, { type: "commentary", line });
    }
  }
  events.on("commentary", publishCommentary);
  server.on("upgrade", upgrade);
  const reconciliation = setInterval(reconcile, reconcileMs);
  reconciliation.unref();
  const timer = setInterval(() => {
    for (const client of clients.values()) {
      if (!client.alive) { client.ws.terminate(); continue; }
      client.alive = false;
      if (client.ws.readyState === WebSocket.OPEN) client.ws.ping();
    }
  }, heartbeatMs);
  timer.unref();

  return {
    close() {
      if (closing) return closing;
      clearInterval(timer);
      clearInterval(reconciliation);
      events.off("ball", publish);
      events.off("leaderboard", publishLeaderboard);
      events.off("chat", publishChat);
      events.off("commentary", publishCommentary);
      server.off("upgrade", upgrade);
      for (const ws of clients.keys()) ws.close(1001, "Server shutdown");
      const deadline = setTimeout(() => {
        for (const ws of clients.keys()) ws.terminate();
      }, 1000);
      closing = new Promise(resolve => wss.close(() => { clearTimeout(deadline); resolve(); }));
      return closing;
    }
  };
}
