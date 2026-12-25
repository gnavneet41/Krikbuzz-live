import mongoose from "mongoose";
import { matchIdField, nonnegativeInt } from "./fields.js";

const schema = new mongoose.Schema({
  matchId: matchIdField(),
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  points: nonnegativeInt(0),
  settled: nonnegativeInt(0)
});
schema.index({ matchId: 1, userId: 1 }, { unique: true });
schema.index({ matchId: 1, points: -1, userId: 1 });
export const LeaderboardEntry = mongoose.model("LeaderboardEntry", schema);
