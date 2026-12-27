import { randomUUID } from "node:crypto";
import { Ball } from "../models/Ball.js";
import { Match } from "../models/Match.js";
import { Commentary } from "../models/Commentary.js";
import { DEMO_MATCH_ID, deliveryEvents } from "./matchService.js";
import { generateCommentary, initialLine, inningsHighlightOptions } from "./matchAi.js";
import { statsAt, overSummary } from "./inningsStats.js";

export function createCommentaryWorker(env, matchId = DEMO_MATCH_ID, batchIntervalMs = 6500) {
  let running = false, timer, inFlight, nextBatch = 0, quotaUntil = 0, consecutiveFailures = 0;
  let archiveCursor = 0, archiveEnd;

  async function recoverLegacy() {
    if (archiveEnd === undefined) archiveEnd = (await Ball.findOne({ matchId }, "seq").sort({ seq: -1 }).lean())?.seq ?? 0;
    if (archiveCursor >= archiveEnd) return;
    const rows = await Ball.find({ matchId, seq: { $gt: archiveCursor, $lte: archiveEnd } }).sort({ seq: 1 }).limit(128).lean();
    const existing = await Commentary.find({ matchId, seq: { $in: rows.map(b => b.seq) } }, "seq innings summary").lean();
    const bySeq = new Map(existing.map(line => [line.seq, line]));
    const writes = [];
    let match;
    for (const ball of rows) {
      const old = bySeq.get(ball.seq);
      const needsSummary = (ball.overComplete || ball.inningsComplete) && !old?.summary;
      if (old?.innings && !needsSummary) continue;
      const line = initialLine(ball);
      const metadata = { innings: ball.innings, over: ball.over, badge: line.badge };
      if (needsSummary) {
        match ??= await Match.findOne({ matchId }, "oversPerInnings").lean();
        metadata.summary = overSummary(await statsAt(matchId, ball.innings, ball.seq, match.oversPerInnings));
      }
      // Add missing metadata only. A live worker may have enhanced this row meanwhile.
      if (old) writes.push({ updateOne: { filter: { matchId, seq: ball.seq, ...(needsSummary ? { summary: null } : {}) }, update: { $set: metadata } } });
      else writes.push({ updateOne: { filter: { matchId, seq: ball.seq },
        update: { $setOnInsert: { ...line, ...metadata } }, upsert: true } });
    }
    if (writes.length) await Commentary.bulkWrite(writes);
    archiveCursor = rows.at(-1)?.seq ?? archiveEnd;
  }

  async function processBatch() {
    const now = Date.now();
    if (now < nextBatch || now < quotaUntil) return;
    const lease = randomUUID();
    const due = { matchId, status: "pending", $or: [{ availableAt: null }, { availableAt: { $lte: new Date(now) } }] };
    const candidates = await Commentary.find(due, "seq").sort({ seq: -1 }).limit(11).lean();
    const oldest = await Commentary.findOne(due, "seq").sort({ seq: 1 }).lean();
    if (oldest) candidates.push(oldest);
    if (!candidates.length) return;
    // Claim a bounded batch before making the external request. Expired leases are reclaimable.
    await Commentary.updateMany({ ...due, seq: { $in: candidates.map(c => c.seq) } }, {
      $set: { lease, availableAt: new Date(now + (env.GEMINI_MATCH_TIMEOUT_MS ?? 12000) + 90000) }, $inc: { attempts: 1 }
    });
    const jobs = await Commentary.find({ matchId, lease }).sort({ seq: 1 }).lean();
    if (!jobs.length) return;
    const match = await Match.findOne({ matchId }, "oversPerInnings").lean();
    const exhausted = jobs.filter(job => job.attempts > 3);
    for (const job of exhausted) {
      const update = { status: "ready", fallbackReason: "retry limit reached" };
      const written = await Commentary.updateOne({ _id: job._id, lease }, { $set: update, $unset: { lease: 1 } });
      if (written.modifiedCount) deliveryEvents.emit("commentary", { matchId, seq: job.seq, innings: job.innings,
        over: job.over, text: job.text, source: "fallback", badge: job.badge, summary: job.summary, ...update });
    }
    const balls = await Ball.find({ matchId, seq: { $in: jobs.filter(j => j.attempts <= 3).map(j => j.seq) } }).sort({ seq: 1 }).lean();
    if (!balls.length) return;
    for (const ball of balls) ball.stats = await statsAt(matchId, ball.innings, ball.seq, match.oversPerInnings);
    nextBatch = now + batchIntervalMs;
    let lines, reason, temporary = false;
    try {
      if (env.GEMINI_API_KEY) {
        lines = await generateCommentary(env, balls);
        consecutiveFailures = 0;
      }
      else reason = "API key missing";
    } catch (error) {
      temporary = error.status === 429 || error.status >= 500 || ["TimeoutError","TypeError"].includes(error.name);
      reason = error.status === 429 ? "Gemini quota" : error.name === "TimeoutError" ? "Gemini timeout" : "Gemini response unavailable";
      if (error.status === 429) quotaUntil = Date.now() + Math.max(1000, error.retryMs || 30000);
      else if (temporary && ++consecutiveFailures >= 3) nextBatch = Date.now() + 30000;
    }
    for (const [i, ball] of balls.entries()) {
      const job = jobs.find(j => j.seq === ball.seq);
      const line = lines?.[i];
      const retry = temporary && job.attempts < 3;
      const result = { ...initialLine(ball), status: retry ? "pending" : "ready" };
      if (line) Object.assign(result, { text: line.text, source: "gemini" });
      else result.fallbackReason = reason ?? "unverified commentary";
      const summary = overSummary(ball.stats, line?.analysis);
      if (summary) {
        if (ball.inningsComplete) {
          summary.inningsHighlights = line?.highlights ?? inningsHighlightOptions(ball).slice(0, 3);
        }
        result.summary = summary;
      }
      const written = await Commentary.updateOne({ _id: job._id, lease }, { $set: { ...result,
        availableAt: retry ? new Date(Math.max(quotaUntil, Date.now() + 1000 * 2 ** job.attempts)) : null },
        $unset: { lease: 1, ...(line ? { fallbackReason: 1 } : {}) } });
      if (written.modifiedCount) deliveryEvents.emit("commentary", result);
    }
  }
  async function tick() {
    try { await processBatch(); await recoverLegacy(); }
    catch { console.warn("Commentary storage unavailable. Retrying."); }
    if (running) timer = setTimeout(schedule, 500);
  }
  function schedule() { inFlight = tick(); }
  return {
    start() { if (!running) { running = true; schedule(); } },
    async stop() { running = false; clearTimeout(timer); await inFlight; }
  };
}
