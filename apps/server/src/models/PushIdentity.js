import mongoose from "mongoose";

const schema = new mongoose.Schema({
  _id: String,
  publicKey: { type: String, required: true },
  privateKey: { type: String, required: true, select: false }
}, { versionKey: false });

export const PushIdentity = mongoose.model("PushIdentity", schema);
