import { User, publicUser } from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { verifyToken } from "../utils/jwt.js";

export function authenticate(env) {
  return async (req, res, next) => {
    const authorization = req.get("Authorization") || "";
    const match = /^Bearer ([^\s]+)$/i.exec(authorization);
    if (!match) throw new ApiError(401, "Authentication required", "UNAUTHORIZED");
    let id;
    try {
      id = verifyToken(match[1], env);
    } catch {
      throw new ApiError(401, "Invalid or expired token", "UNAUTHORIZED");
    }
    const user = await User.findById(id);
    if (!user) throw new ApiError(401, "Account unavailable", "UNAUTHORIZED");
    req.user = publicUser(user);
    next();
  };
}
