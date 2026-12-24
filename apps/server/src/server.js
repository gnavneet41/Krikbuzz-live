import dotenv from "dotenv";
import { once } from "node:events";
import { createApp } from "./app.js";
import { readEnv } from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { createSimulator } from "./simulator/simulator.js";

dotenv.config({ quiet: true });
let stage = "configuration";
let simulator, server;
try {
  const env = readEnv(process.env);
  stage = "MongoDB connection";
  await connectDatabase(env.MONGODB_URI);
  if (env.MONGODB_URI) {
    stage = "simulator initialization";
    simulator = createSimulator({
      enabled: env.SIMULATOR_ENABLED, intervalMs: env.BALL_INTERVAL_MS,
      oversPerInnings: env.OVERS_PER_INNINGS
    });
    await simulator.start();
  }
  stage = "HTTP listener";
  server = createApp(env).listen(env.PORT);
  await once(server, "listening");
  console.log("API listening on port", env.PORT);

  let shuttingDown = false;
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      await Promise.all([new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      }), simulator?.stop()]);
    } catch {
      process.exitCode = 1;
    } finally {
      await disconnectDatabase();
    }
  }
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} catch (error) {
  console.error(stage === "configuration" ? error.message : "Startup failed at " + stage);
  try { await simulator?.stop(); } finally {
    if (server?.listening) server.close();
    await disconnectDatabase();
    process.exitCode = 1;
  }
}
