import express from "express";
import { z } from "zod";
import { buckets } from "@krikbuzz/shared/predictions.js";
import { validate } from "../middleware/validate.js";
import { submitPrediction, getLeaderboard } from "../services/predictionService.js";
import { matches, balls, simulate } from "../controllers/matchController.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { databaseStatus } from "../config/database.js";
import { ApiError } from "../utils/ApiError.js";
import { recentChat, sendChat } from "../services/chatService.js";
import { askMatch } from "../services/matchAi.js";
import { Commentary } from "../models/Commentary.js";
import { Match } from "../models/Match.js";
import { statsAt } from "../services/inningsStats.js";

export function matchRoutes(env) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!env.MONGODB_URI || databaseStatus() !== "connected") {
      throw new ApiError(503, "Database unavailable", "DATABASE_UNAVAILABLE");
    }
    next();
  });
  router.get("/", matches);
  router.get("/:id/balls", balls);
  router.post("/:id/ask", validate(z.strictObject({ question: z.string().trim().min(1).max(300) })), async (req, res) => {
    res.json(await askMatch(req.params.id, req.body.question, env));
  });
  router.get("/:id/commentary", async (req, res) => {
    const matchId = req.params.id;
    if (!await Match.exists({ matchId })) throw new ApiError(404, "Match not found", "MATCH_NOT_FOUND");
    const lines = await Commentary.find({ matchId, text: { $type: "string" } }, "matchId innings over seq badge status source text fallbackReason summary -_id")
      .sort({ seq: -1 }).limit(20).lean();
    res.json({ lines });
  });
  router.get("/:id/intelligence", async (req, res) => {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) throw new ApiError(404, "Match not found", "MATCH_NOT_FOUND");
    const stats = await statsAt(match.matchId, match.innings, match.lastSeq, match.oversPerInnings);
    res.json({ ...stats, innings: match.innings });
  });
  router.get("/:id/chat", async (req, res) => {
    res.json({ messages: await recentChat(req.params.id) });
  });
  router.post("/:id/chat", authenticate(env), validate(z.strictObject({
    message: z.string().max(300).trim().min(1).refine(text =>
      /[^\p{White_Space}\p{Cf}]/u.test(text) && !/[\p{Cc}]/u.test(text.replaceAll("\n", "")))
  })), async (req, res) => {
    const result = await sendChat(req.params.id, req.user, req.body.message, env);
    if (result.retryAfter) {
      return res.set("Retry-After", String(result.retryAfter)).status(429).json({
        error: "Five messages per ten seconds. Try again shortly.", code: "CHAT_RATE_LIMIT", retryAfter: result.retryAfter
      });
    }
    res.status(201).json(result);
  });
  router.post("/:id/predictions", authenticate(env), authorize("fan"), validate(z.strictObject({
    innings: z.int().positive(), over: z.int().positive(), bucket: z.enum(buckets)
  })), async (req, res) => {
    const prediction = await submitPrediction(req.params.id, req.user.id, req.body);
    res.status(201).json({ prediction });
  });
  router.get("/:id/leaderboard", async (req, res) => {
    const raw = req.query.offset ?? "0";
    if (typeof raw !== "string" || !/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
      throw new ApiError(400, "Invalid leaderboard offset", "INVALID_INPUT");
    }
    res.json(await getLeaderboard(req.params.id, Number(raw)));
  });
  router.post("/:id/simulate", authenticate(env), authorize("admin"), simulate);
  return router;
}
