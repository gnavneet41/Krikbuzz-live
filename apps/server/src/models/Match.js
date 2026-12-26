import mongoose from "mongoose";
import { matchIdField, nonnegativeInt } from "./fields.js";

const schema = new mongoose.Schema({
  matchId: { ...matchIdField(), unique: true },
  innings: { ...nonnegativeInt(1), min: 1 },
  playerCard: mongoose.Schema.Types.Mixed,
  firstInningsCard: mongoose.Schema.Types.Mixed,
  lastSeq: nonnegativeInt(0),
  predictionRevision: nonnegativeInt(0),
  totalRuns: nonnegativeInt(0),
  wickets: { ...nonnegativeInt(0), max: 10 },
  legalBalls: nonnegativeInt(0),
  overRuns: nonnegativeInt(0),
  overStarted: { type: Boolean, default: false },
  target: { type: Number, default: null, min: 1, validate: value => value === null || Number.isSafeInteger(value) },
  freeHit: { type: Boolean, default: false },
  inningsComplete: { type: Boolean, default: false },
  endReason: { type: String, enum: ["all-out", "overs-complete", "target-reached", null], default: null },
  simulatorOwner: { type: String, default: null },
  simulatorLeaseUntil: { type: Date, default: () => new Date(0) },
  oversPerInnings: { ...nonnegativeInt(20), min: 1 }
}, { timestamps: true });
export const Match = mongoose.model("Match", schema);
