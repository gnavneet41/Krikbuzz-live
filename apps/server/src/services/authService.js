import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { createHash, timingSafeEqual } from "node:crypto";
import { User, publicUser } from "../models/User.js";
import { RegistrationState } from "../models/RegistrationState.js";
import { ApiError } from "../utils/ApiError.js";
import { issueToken } from "../utils/jwt.js";

function matchesSecret(provided, expected) {
  const digest = value => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(provided || ""), digest(expected));
}

export function createAuthService(env) {
  let dummyHash;
  const response = user => ({ token: issueToken(user, env), user: publicUser(user) });

  async function signup({ email, name, password }, bootstrapToken) {
    const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
    let user;
    try {
      await mongoose.connection.transaction(async session => {
        // Serialize first-registration decisions and insert the account in the same transaction.
        const state = await RegistrationState.findOneAndUpdate(
          { _id: "signup" }, { $inc: { count: 1 } },
          { session, returnDocument: "before" }
        );
        if (!state) throw new ApiError(503, "Registration unavailable", "REGISTRATION_UNAVAILABLE");
        let role = "fan";
        if (state.count === 0 && env.ADMIN_BOOTSTRAP_ENABLED) {
          if (email !== env.ADMIN_BOOTSTRAP_EMAIL ||
              !matchesSecret(bootstrapToken, env.ADMIN_BOOTSTRAP_TOKEN)) {
            throw new ApiError(403, "Initial registration requires admin bootstrap credentials", "BOOTSTRAP_REQUIRED");
          }
          role = "admin";
        }
        [user] = await User.create([{ email, name, passwordHash, role }], { session });
      });
    } catch (error) {
      if (error.code === 11000) {
        throw new ApiError(409, "Email already registered", "EMAIL_EXISTS");
      }
      throw error;
    }
    return response(user);
  }

  async function login({ email, password }) {
    const user = await User.findOne({ email }).select("+passwordHash");
    if (!user) dummyHash ??= bcrypt.hash("unregistered-account", env.BCRYPT_ROUNDS);
    const match = await bcrypt.compare(password, user ? user.passwordHash : await dummyHash);
    if (!user || !match) throw new ApiError(401, "Invalid email or password", "INVALID_CREDENTIALS");
    return response(user);
  }

  return { signup, login };
}
