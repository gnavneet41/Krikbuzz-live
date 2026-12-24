import { ApiError } from "../utils/ApiError.js";

export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) throw new ApiError(401, "Authentication required", "UNAUTHORIZED");
    if (!roles.includes(req.user.role)) {
      throw new ApiError(403, "Insufficient permissions", "FORBIDDEN");
    }
    next();
  };
}
