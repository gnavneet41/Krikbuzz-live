import { openingCard, participants, recordDelivery } from "@krikbuzz/shared/playerRecords.js";
import mongoose from "mongoose";
import { EventEmitter } from "node:events";
import { Match } from "../models/Match.js";
import { Ball } from "../models/Ball.js";
import { Commentary } from "../models/Commentary.js";
import { initialLine } from "./matchAi.js";
import { overSummary, statsAt } from "./inningsStats.js";
import { ApiError } from "../utils/ApiError.js";
import { calculateDelivery, prepareInnings, formatOvers, runRate } from "../simulator/scoreCalculator.js";
import { generateBall } from "../simulator/ballGenerator.js";
import { settlePredictions, leaderboardPage } from "./predictionService.js";

export const DEMO_MATCH_ID = "demo";
export const LEASE_MS = 8000;
export const deliveryEvents = new EventEmitter();

export function serializeMatch(match) {
  const { matchId, innings, lastSeq, totalRuns, wickets, legalBalls, overRuns,
    overStarted, oversPerInnings, freeHit, target, inningsComplete, endReason, createdAt, updatedAt } = match;
  const players = matchId === DEMO_MATCH_ID ? {
    fixtureName: "India vs New Zealand",
    playerCard: match.playerCard ?? (lastSeq === 0 ? openingCard(innings) : null),
    firstInningsCard: match.firstInningsCard ?? null
  } : {};
  return { ...players, matchId, status: "live", innings, gameNumber: Math.ceil(innings / 2),
    inningsInGame: (innings - 1) % 2 + 1, lastSeq, totalRuns, wickets,
    legalBalls, overs: formatOvers(legalBalls), runRate: runRate(totalRuns, legalBalls),
    overRuns, overStarted, oversPerInnings, freeHit, target, inningsComplete, endReason, createdAt, updatedAt };
}

export function serializeBall(ball) {
  const fields = { ...ball };
  delete fields._id;
  delete fields.__v;
  return { ...fields, overs: formatOvers(ball.legalBalls), runRate: runRate(ball.totalRuns, ball.legalBalls) };
}

export async function ensureDemoMatch(oversPerInnings = 20) {
  try {
    // Upsert never overwrites the persisted score or sequence.
    return await Match.findOneAndUpdate({ matchId: DEMO_MATCH_ID },
      { $setOnInsert: { matchId: DEMO_MATCH_ID, oversPerInnings, createdAt: new Date(), updatedAt: new Date() } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, timestamps: false }).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Match.findOne({ matchId: DEMO_MATCH_ID }).lean();
  }
}

export async function listMatches() {
  return (await Match.find().sort({ matchId: 1 }).lean()).map(serializeMatch);
}

export async function getBalls(matchId, since, limit) {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) throw new ApiError(404, "Match not found", "MATCH_NOT_FOUND");
  // Capture a committed upper bound, so newer deliveries do not change this page.
  const query = Ball.find({ matchId, seq: { $gt: since, $lte: match.lastSeq } })
    .sort({ seq: 1 }).lean();
  if (limit !== undefined) query.limit(limit + 1);
  const docs = await query;
  const hasMore = limit !== undefined && docs.length > limit;
  const balls = (hasMore ? docs.slice(0, limit) : docs).map(serializeBall);
  return { matchId, balls, lastSeq: match.lastSeq, nextSince: balls.at(-1)?.seq ?? since, hasMore };
}

export async function appendBall(matchId, { owner, generate = generateBall } = {}) {
  let committed = null;
  let standings;
  let pendingLine;
  await mongoose.connection.transaction(async session => {
    committed = null;
    standings = null;
    pendingLine = null;
    let match;
    if (owner) {
      // The lease is renewed and the score updated inside the same transaction.
      // MongoDB's clock avoids relying on worker clocks. A stale owner cannot write.
      match = await Match.findOneAndUpdate({
        matchId,
        $or: [{ simulatorOwner: owner },
          { $expr: { $lte: [{ $ifNull: ["$simulatorLeaseUntil", new Date(0)] }, "$$NOW"] } }]
      }, [{ $set: { simulatorOwner: owner, simulatorLeaseUntil: { $add: ["$$NOW", LEASE_MS] } } }],
      { session, returnDocument: "after", updatePipeline: true, timestamps: false }).lean();
      if (!match) return;
    } else {
      match = await Match.findOne({ matchId }).session(session).lean();
      if (!match) throw new ApiError(404, "Match not found", "MATCH_NOT_FOUND");
    }

    const current = prepareInnings(match);
    const { delivery, state } = calculateDelivery(current, generate(current));
    if (matchId === DEMO_MATCH_ID) {
      const newInnings = current.innings !== match.innings;
      const card = newInnings || match.lastSeq === 0 ? openingCard(current.innings) : match.playerCard;
      if (card) {
        Object.assign(delivery, participants(card, delivery.over));
        state.playerCard = recordDelivery(card, delivery);
      }
      if (newInnings) state.firstInningsCard = current.innings % 2 === 0 ? match.playerCard ?? null : null;
    }
    const [ball] = await Ball.create([delivery], { session });
    const line = initialLine(delivery);
    if (delivery.overComplete || delivery.inningsComplete) {
      line.summary = overSummary(await statsAt(matchId, delivery.innings, delivery.seq, match.oversPerInnings, session));
    }
    await Commentary.create([line], { session });
    pendingLine = line;
    const updated = await Match.findOneAndUpdate({ matchId, lastSeq: match.lastSeq },
      { $set: state }, { session, returnDocument: "after", runValidators: true }).lean();
    if (!updated) throw new Error("Match sequence changed during transaction");
    if ((delivery.overComplete || delivery.inningsComplete) && await settlePredictions(delivery, session)) {
      standings = await leaderboardPage(matchId, delivery.seq, session);
    }
    committed = { ball: serializeBall(ball.toObject()), match: serializeMatch(updated) };
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
  // Expose the delivery only after the transaction commits.
  if (committed) deliveryEvents.emit("ball", committed.ball);
  if (pendingLine) deliveryEvents.emit("commentary", pendingLine);
  if (standings) deliveryEvents.emit("leaderboard", standings);
  return committed;
}

export async function releaseLease(matchId, owner) {
  await Match.updateOne({ matchId, simulatorOwner: owner },
    { $set: { simulatorOwner: null, simulatorLeaseUntil: new Date(0) } }, { timestamps: false });
}
