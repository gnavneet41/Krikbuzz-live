import express from "express";
import { matches, balls, simulate } from "../controllers/matchController.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { databaseStatus } from "../config/database.js";
import { ApiError } from "../utils/ApiError.js";

export function matchRoutes(env) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!env.MONGODB_URI || databaseStatus() !== "connected") {
      throw new ApiError(503, "Database unavailable", "DATABASE_UNAVAILABLE");
    }
    next();
  });
  router.get("/", matches);
  router.get("/:id/balls", balls);
  router.post("/:id/simulate", authenticate(env), authorize("admin"), simulate);
  return router;
}
