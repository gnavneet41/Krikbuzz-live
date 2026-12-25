import mongoose from "mongoose";
import { buckets } from "@krikbuzz/shared/predictions.js";
import { matchIdField, positiveInt } from "./fields.js";

const schema = new mongoose.Schema({
  matchId: matchIdField(),
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  innings: positiveInt(),
  over: positiveInt(),
  bucket: { type: String, enum: buckets, required: true },
  points: { type: Number, enum: [0, 3, 10], default: 0 },
  status: { type: String, enum: ["pending", "settled", "void"], default: "pending" }
}, { timestamps: true });
schema.index({ matchId: 1, userId: 1, innings: 1, over: 1 }, { unique: true });
schema.index({ matchId: 1, innings: 1, over: 1, status: 1 });
export const Prediction = mongoose.model("Prediction", schema);
