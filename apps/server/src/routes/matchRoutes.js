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
import { Ball } from "../models/Ball.js";
import { Prediction } from "../models/Prediction.js";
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
    const before = req.query.before;
    if (before !== undefined && (typeof before !== "string" || !/^\d+$/.test(before) || !Number.isSafeInteger(Number(before)))) {
      throw new ApiError(400, "Invalid commentary cursor", "INVALID_INPUT");
    }
    const cursor = before === undefined ? {} : { seq: { $lt: Number(before) } };
    const lines = await Commentary.find({ matchId, ...cursor, text: { $type: "string" } }, "matchId innings over seq badge status source text fallbackReason summary -_id")
      .sort({ seq: -1 }).limit(20).lean();
    const deliveries = await Ball.find({ matchId, seq: { $in: lines.map(line => line.seq) } }, "seq ball runs extras inningsComplete").lean();
    const bySeq = new Map(deliveries.map(({seq, ball, runs, extras, inningsComplete}) => [seq, {ball, runs, extras, inningsComplete}]));
    res.json({ lines: lines.map(line => ({ ...line, ...bySeq.get(line.seq) })) });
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
  const chatText = z.string().max(300).trim().min(1).refine(text =>
      /[^\p{White_Space}\p{Cf}]/u.test(text) && !/[\p{Cc}]/u.test(text.replaceAll("\n", "")));
  router.post("/:id/chat", authenticate(env), validate(z.union([
    z.strictObject({ text: chatText }).transform(({ text }) => ({ message: text })),
    z.strictObject({ message: chatText })
  ])), async (req, res) => {
    const result = await sendChat(req.params.id, req.user, req.body.message, env);
    if (result.retryAfter) {
      return res.set("Retry-After", String(result.retryAfter)).status(429).json({
        error: "Five messages per ten seconds. Try again shortly.", code: "CHAT_RATE_LIMIT", retryAfter: result.retryAfter
      });
    }
    res.status(201).json(result);
  });
  router.get("/:id/predictions", authenticate(env), authorize("fan"), async (req, res) => {
    const predictions = await Prediction.find({matchId:req.params.id,userId:req.user.id}, "innings over bucket status points -_id")
      .sort({innings:-1, over:-1}).limit(40).lean();
    const targets = predictions.filter(row => row.status === "settled").map(({innings,over}) => ({innings,over}));
    const balls = targets.length ? await Ball.find({matchId:req.params.id,overComplete:true,$or:targets}, "innings over overRuns").lean() : [];
    const totals = new Map(balls.map(ball => [ball.innings+"/"+ball.over, ball.overRuns]));
    res.json({predictions: predictions.map(row => ({...row,actualRuns:totals.get(row.innings+"/"+row.over) ?? null}))});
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
