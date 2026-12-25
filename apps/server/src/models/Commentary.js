import mongoose from "mongoose";
import { matchIdField, positiveInt, nonnegativeInt } from "./fields.js";

const schema = new mongoose.Schema({
  matchId: matchIdField(),
  seq: positiveInt(),
  status: { type: String, enum: ["pending", "ready", "failed"], default: "pending" },
  text: { type: String, trim: true, maxlength: 400, required() { return this.status === "ready"; } },
  source: { type: String, enum: ["gemini", "fallback"], required() { return this.status === "ready"; } },
  attempts: nonnegativeInt(0),
  fallbackReason: String,
  innings: Number, over: Number, badge: String,
  lease: String, availableAt: Date, summary: mongoose.Schema.Types.Mixed
}, { timestamps: true });
schema.index({ matchId: 1, seq: 1 }, { unique: true });
schema.index({ status: 1, updatedAt: 1 });
schema.index({ matchId: 1, status: 1, availableAt: 1, seq: -1 });
export const Commentary = mongoose.model("Commentary", schema);
