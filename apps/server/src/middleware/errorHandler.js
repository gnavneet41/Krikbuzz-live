import { ApiError } from "../utils/ApiError.js";

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof ApiError) {
    return res.status(error.status).json({ error: error.message, code: error.code });
  }
  if (error.code === 11000) {
    return res.status(409).json({ error: "Resource already exists", code: "DUPLICATE_RESOURCE" });
  }
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON", code: "INVALID_JSON" });
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({ error: "Request body too large", code: "BODY_TOO_LARGE" });
  }
  if (["MongoServerSelectionError", "MongoNetworkError", "MongoNotConnectedError"].includes(error.name)) {
    return res.status(503).json({ error: "Database unavailable", code: "DATABASE_UNAVAILABLE" });
  }
  console.error("Request failed:", error.name);
  res.status(500).json({ error: "Internal server error", code: "INTERNAL_ERROR" });
}
