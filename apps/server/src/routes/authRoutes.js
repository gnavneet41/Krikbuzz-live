import express from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { createAuthService } from "../services/authService.js";
import { createAuthController } from "../controllers/authController.js";
import { validate } from "../middleware/validate.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { ApiError } from "../utils/ApiError.js";
import { databaseStatus } from "../config/database.js";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(8).refine(value => Buffer.byteLength(value, "utf8") <= 72 && !value.includes("\0"));
const signup = z.strictObject({ email, password, name: z.string().trim().min(1).max(80) });
const login = z.strictObject({ email, password });

export function authRoutes(env) {
  const router = express.Router();
  const controller = createAuthController(createAuthService(env));
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false,
    message: { error: "Too many authentication attempts. Try again later.", code: "RATE_LIMITED" }
  });
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!env.MONGODB_URI || databaseStatus() !== "connected") {
      throw new ApiError(503, "Database unavailable", "DATABASE_UNAVAILABLE");
    }
    next();
  });
  router.post("/signup", limiter, validate(signup), controller.signup);
  router.post("/login", limiter, validate(login), controller.login);
  router.get("/me", authenticate(env), controller.me);
  router.get("/admin-check", authenticate(env), authorize("admin"), controller.adminCheck);
  return router;
}
