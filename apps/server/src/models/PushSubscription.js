import mongoose from "mongoose";

const schema = new mongoose.Schema({
  endpoint: { type: String, required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  keys: { p256dh: String, auth: String }
});

export const PushSubscription = mongoose.model("PushSubscription", schema);
