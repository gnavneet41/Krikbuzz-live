import dotenv from "dotenv";
import { once } from "node:events";
import { createServer } from "node:http";
import { attachMatchFeed } from "./websocket/matchFeed.js";
import { createApp } from "./app.js";
import { readEnv } from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { createSimulator } from "./simulator/simulator.js";
import { createCommentaryWorker } from "./services/commentaryWorker.js";
import { deliveryEvents } from "./services/matchService.js";
import { createLiveRelay } from "./services/liveRelay.js";
import { provisionPush, startWicketPush } from "./services/wicketPush.js";

dotenv.config({ quiet: true });
let stage = "configuration";
let simulator, server, feed, commentary, relay, stopPush;
try {
  let env = readEnv({
    ...process.env,
    CLIENT_ORIGIN: process.env.CLIENT_ORIGIN || process.env.RENDER_EXTERNAL_URL || undefined
  });
  stage = "MongoDB connection";
  await connectDatabase(env.MONGODB_URI);
  if (env.MONGODB_URI) {
    stage = "Wicket push identity initialization";
    env = await provisionPush(env);
    stage = "simulator initialization";
    simulator = createSimulator({
      enabled: env.SIMULATOR_ENABLED, intervalMs: env.BALL_INTERVAL_MS,
      oversPerInnings: env.OVERS_PER_INNINGS
    });
    await simulator.start();
  }
  stage = "HTTP listener";
  server = createServer(createApp(env, { serveWeb: process.env.RENDER === "true" }));
  if (env.REDIS_URL) relay = createLiveRelay(env.REDIS_URL, deliveryEvents);
  feed = attachMatchFeed(server, { origin: env.CLIENT_ORIGIN, events: relay?.events });
  stopPush = startWicketPush(env, deliveryEvents);
  server.listen(env.PORT);
  await once(server, "listening");
  if (env.MONGODB_URI) {
    commentary = createCommentaryWorker(env);
    commentary.start();
  }
  console.log("API listening on port", env.PORT);

  let shuttingDown = false;
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    stopPush?.();
    relay?.close();
    try {
      await Promise.all([new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      }), simulator?.stop(), commentary?.stop(), feed.close()]);
    } catch {
      process.exitCode = 1;
    } finally {
      await disconnectDatabase();
    }
  }
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} catch (error) {
  stopPush?.();
  relay?.close();
  console.error(stage === "configuration" ? error.message : "Startup failed at " + stage);
  try { await Promise.all([simulator?.stop(), feed?.close()]); } finally {
    if (server?.listening) server.close();
    await disconnectDatabase();
    process.exitCode = 1;
  }
}
