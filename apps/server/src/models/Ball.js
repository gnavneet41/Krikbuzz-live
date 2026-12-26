import mongoose from "mongoose";
import { matchIdField, nonnegativeInt, positiveInt } from "./fields.js";

const schema = new mongoose.Schema({
  matchId: matchIdField(),
  seq: positiveInt(),
  innings: positiveInt(),
  over: positiveInt(),
  ball: { ...positiveInt(), max: 6 },
  striker: String,
  nonStriker: String,
  bowler: String,
  target: { type: Number, default: null, min: 1 },
  isFreeHit: { type: Boolean, default: false },
  nextFreeHit: { type: Boolean, default: false },
  overRuns: nonnegativeInt(0),
  overComplete: { type: Boolean, default: false },
  inningsComplete: { type: Boolean, default: false },
  endReason: { type: String, enum: ["all-out", "overs-complete", "target-reached", null], default: null },
  batRuns: nonnegativeInt(),
  extras: nonnegativeInt(),
  runs: nonnegativeInt(),
  extraType: { type: String, enum: ["none", "wide", "no-ball", "bye", "leg-bye"], default: "none" },
  isLegal: { type: Boolean, required: true },
  isWicket: { type: Boolean, required: true },
  totalRuns: nonnegativeInt(),
  wickets: { ...nonnegativeInt(), max: 10 },
  legalBalls: nonnegativeInt()
}, { timestamps: true });
schema.index({ matchId: 1, seq: 1 }, { unique: true });
schema.index({ matchId: 1, innings: 1, over: 1 });
schema.pre("validate", function () {
  if (this.isWicket && (!this.isLegal || this.isFreeHit || this.runs !== 0)) {
    this.invalidate("isWicket", "Simulator supports ordinary wickets on legal dot balls only");
  }
  if (this.runs !== this.batRuns + this.extras) this.invalidate("runs", "Runs must equal bat runs plus extras");
  if (this.isLegal !== !["wide", "no-ball"].includes(this.extraType)) this.invalidate("isLegal", "Invalid delivery legality");
  if (["wide", "no-ball", "bye", "leg-bye"].includes(this.extraType) && this.extras < 1) this.invalidate("extras", "Extras are required for this delivery");
  if (this.extraType === "none" && this.extras !== 0) this.invalidate("extras", "Unexpected extras");
  if (["wide", "bye", "leg-bye"].includes(this.extraType) && this.batRuns !== 0) this.invalidate("batRuns", "Invalid bat runs");
});
export const Ball = mongoose.model("Ball", schema);
