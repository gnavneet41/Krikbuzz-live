import { User } from "./User.js";
import { Match } from "./Match.js";
import { Ball } from "./Ball.js";
import { Prediction } from "./Prediction.js";
import { LeaderboardEntry } from "./LeaderboardEntry.js";
import { ChatMessage } from "./ChatMessage.js";
import { Commentary } from "./Commentary.js";
import { RegistrationState } from "./RegistrationState.js";
import { PushSubscription } from "./PushSubscription.js";

export async function initializeModels() {
  await Promise.all([User, Match, Ball, Prediction, LeaderboardEntry, ChatMessage, Commentary, RegistrationState, PushSubscription].map(model => model.init()));
  // Preserve the registration history even if the original admin is deleted.
  const count = await User.countDocuments();
  try {
    await RegistrationState.updateOne({ _id: "signup" }, { $setOnInsert: { count } }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}
