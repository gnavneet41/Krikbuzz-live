import mongoose from "mongoose";
const schema = new mongoose.Schema({
  _id: String,
  count: { type: Number, required: true, min: 0 }
}, { versionKey: false });
export const RegistrationState = mongoose.model("RegistrationState", schema);
