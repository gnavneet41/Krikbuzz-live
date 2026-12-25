import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  chatWindow: { type: new mongoose.Schema({ times: [Date], retryAfter: Number }, { _id: false }), select: false },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ["fan", "admin"], default: "fan", required: true }
}, {
  timestamps: true,
  toJSON: { transform(_doc, value) { delete value.passwordHash; delete value.__v; return value; } }
});

export function publicUser(user) {
  return { id: String(user._id), email: user.email, name: user.name, role: user.role };
}

export const User = mongoose.model("User", userSchema);
