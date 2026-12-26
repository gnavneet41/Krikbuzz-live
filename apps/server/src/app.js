import express from "express";
import cors from "cors";
import helmet from "helmet";
import { authRoutes } from "./routes/authRoutes.js";
import { matchRoutes } from "./routes/matchRoutes.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { databaseStatus } from "./config/database.js";

export function createApp(env) {
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: [env.CLIENT_ORIGIN] }));
  app.get("/api/health", (req, res) => {
    const database = env.MONGODB_URI ? databaseStatus() : "disabled";
    const ok = database !== "disconnected";
    res.set("Cache-Control", "no-store").status(ok ? 200 : 503).json({
      status: ok ? "ok" : "degraded", ...(!ok || req.query.details === "1" ? { database } : {})
    });
  });
  app.use(express.json({ limit: "16kb" }));
  app.use("/api/auth", authRoutes(env));
  app.use("/api/matches", matchRoutes(env));
  app.use((req, res) => res.status(404).json({ error: "Route not found" }));
  app.use(errorHandler);
  return app;
}
