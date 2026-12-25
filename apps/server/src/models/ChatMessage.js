import mongoose from "mongoose";
import { matchIdField } from "./fields.js";

const schema = new mongoose.Schema({
  matchId: matchIdField(),
  approved: { type: Boolean, required: true },
  name: { type: String, required: true, maxlength: 80 },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  message: { type: String, required: true, trim: true, minlength: 1, maxlength: 300 }
}, { timestamps: true });
schema.index({ matchId: 1, createdAt: 1, _id: 1 });
export const ChatMessage = mongoose.model("ChatMessage", schema);
