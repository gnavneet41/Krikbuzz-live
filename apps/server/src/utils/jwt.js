import jwt from "jsonwebtoken";
import mongoose from "mongoose";

const issuer = "krikbuzz-live";
const audience = "krikbuzz-web";

export function issueToken(user, env) {
  return jwt.sign({}, env.JWT_SECRET, {
    algorithm: "HS256", subject: String(user._id), issuer, audience,
    expiresIn: env.JWT_TTL_SECONDS
  });
}

export function verifyToken(token, env) {
  const claims = jwt.verify(token, env.JWT_SECRET, {
    algorithms: ["HS256"], issuer, audience
  });
  if (!claims || typeof claims !== "object" ||
      !mongoose.isObjectIdOrHexString(claims.sub) || !Number.isInteger(claims.exp)) {
    throw new Error("Invalid token claims");
  }
  return claims.sub;
}
