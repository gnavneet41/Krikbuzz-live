import mongoose from "mongoose";
import { buckets, predictionPoints, predictionWindow } from "@krikbuzz/shared/predictions.js";
import { Match } from "../models/Match.js";
import { Prediction } from "../models/Prediction.js";
import { LeaderboardEntry } from "../models/LeaderboardEntry.js";
import { ApiError } from "../utils/ApiError.js";

const transactionOptions = { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } };
const missingMatch = () => new ApiError(404, "Match not found", "MATCH_NOT_FOUND");

export async function submitPrediction(matchId, userId, { innings, over, bucket }) {
  try {
    return await mongoose.connection.transaction(async session => {
      // A real write on the delivery's match document serializes submissions with the first ball.
      const match = await Match.findOneAndUpdate({ matchId }, { $inc: { predictionRevision: 1 } },
        { session, returnDocument: "after", timestamps: false }).lean();
      if (!match) throw missingMatch();
      const window = predictionWindow(match);
      if (over > match.oversPerInnings || innings > window.innings) {
        throw new ApiError(400, "Over is outside the available innings", "INVALID_TARGET");
      }
      if (innings < window.innings || over < window.firstOver) {
        throw new ApiError(409, "Predictions for this over are locked", "OVER_LOCKED");
      }
      const [row] = await Prediction.create([{ matchId, userId, innings, over, bucket }], { session });
      return { id: String(row._id), matchId, innings, over, bucket, status: row.status, points: row.points };
    }, transactionOptions);
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, "You already predicted this over", "DUPLICATE_PREDICTION");
    throw error;
  }
}

// Called within the same transaction as the delivery. Only pending records can earn points.
export async function settlePredictions(ball, session) {
  const { matchId, innings, over } = ball;
  const pending = { matchId, innings, status: "pending" };
  if (ball.inningsComplete) {
    const unused = ball.overComplete ? { $gt: over } : { $gte: over };
    await Prediction.updateMany({ ...pending, over: unused }, { $set: { status: "void", points: 0 } }, { session });
  }
  if (!ball.overComplete) return false;
  let changed = false;
  for (const bucket of buckets) {
    const filter = { ...pending, over, bucket };
    const points = predictionPoints(bucket, ball.overRuns);
    // Limit each batch of writes while keeping the complete over atomic.
    for (;;) {
      const rows = await Prediction.find(filter, "userId").limit(250).session(session).lean();
      if (!rows.length) break;
      await Prediction.updateMany({ ...filter, _id: { $in: rows.map(row => row._id) } },
        { $set: { status: "settled", points } }, { session });
      await LeaderboardEntry.bulkWrite(rows.map(({ userId }) => ({ updateOne: {
        filter: { matchId, userId }, update: { $inc: { points, settled: 1 } }, upsert: true
      } })), { session });
      changed = true;
    }
  }
  return changed;
}

export async function leaderboardPage(matchId, seq, session, offset = 0) {
  const rows = await LeaderboardEntry.find({ matchId }).sort({ points: -1, userId: 1 })
    .skip(offset).limit(51).session(session).populate({ path: "userId", select: "name" }).lean();
  return { matchId, seq, hasMore: rows.length > 50, entries: rows.slice(0, 50).map((row, i) => ({
    rank: offset + i + 1, userId: row.userId?._id?.toString(), name: row.userId?.name ?? "Former fan", points: row.points, settled: row.settled
  })) };
}

export function getLeaderboard(matchId, offset) {
  return mongoose.connection.transaction(async session => {
    const match = await Match.findOne({ matchId }, "lastSeq").session(session).lean();
    if (!match) throw missingMatch();
    return leaderboardPage(matchId, match.lastSeq, session, offset);
  }, transactionOptions);
}
