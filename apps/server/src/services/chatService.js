import { Match } from "../models/Match.js";
import { User } from "../models/User.js";
import { ChatMessage } from "../models/ChatMessage.js";
import { ApiError } from "../utils/ApiError.js";
import { moderateChat } from "./chatModeration.js";
import { deliveryEvents } from "./matchService.js";

async function requireMatch(matchId) {
  if (!await Match.exists({ matchId })) throw new ApiError(404, "Match not found", "MATCH_NOT_FOUND");
}

async function reserveAttempt(userId) {
  // The existing user document is the lock, including on the user's first request.
  const active = { $filter: { input: { $ifNull: ["$chatWindow.times", []] }, as: "at",
    cond: { $gt: ["$$at", { $subtract: ["$$NOW", 10000] }] } } };
  const window = { $let: { vars: { active }, in: { $cond: [
    { $lt: [{ $size: "$$active" }, 5] },
    { times: { $concatArrays: ["$$active", ["$$NOW"]] }, retryAfter: 0 },
    { times: "$$active", retryAfter: { $ceil: { $divide: [
      { $subtract: [{ $add: [{ $min: "$$active" }, 10000] }, "$$NOW"] }, 1000
    ] } } }
  ] } } };
  const user = await User.findOneAndUpdate({ _id: userId }, [{ $set: { chatWindow: window } }],
    { returnDocument: "after", updatePipeline: true, timestamps: false, writeConcern: { w: "majority" } })
    .select("+chatWindow").lean();
  if (!user) throw new ApiError(401, "Account unavailable", "UNAUTHORIZED");
  return user.chatWindow.retryAfter;
}

function publicMessage(row) {
  return { id: String(row._id), matchId: row.matchId, name: row.name, message: row.message, createdAt: row.createdAt };
}

export async function recentChat(matchId) {
  await requireMatch(matchId);
  const rows = await ChatMessage.find({ matchId, approved: true }).sort({ createdAt: -1, _id: -1 }).limit(50).lean();
  return rows.reverse().map(publicMessage);
}

export async function sendChat(matchId, user, message, env) {
  await requireMatch(matchId);
  const retryAfter = await reserveAttempt(user.id);
  if (retryAfter) return { retryAfter };
  if (!await moderateChat(message, env)) {
    throw new ApiError(422, "Please rephrase your message before posting.", "CHAT_REJECTED");
  }
  const row = new ChatMessage({ matchId, userId: user.id, name: user.name, message, approved: true });
  await row.save({ w: "majority" });
  const saved = publicMessage(row);
  deliveryEvents.emit("chat", saved);
  return { message: saved };
}
