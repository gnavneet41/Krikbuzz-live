import express from "express";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { PushSubscription } from "../models/PushSubscription.js";
import { authenticate } from "../middleware/authenticate.js";
import { validate } from "../middleware/validate.js";
import { pushSettings, validPushEndpoint } from "../services/wicketPush.js";

const endpoint = z.string().max(2048).refine(validPushEndpoint);
const keys = z.strictObject({
  p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
  auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/)
});

export function pushRoutes(env) {
  const router = express.Router();
  const settings = pushSettings(env);
  router.get("/key", (_req, res) => res.json({ publicKey: settings?.publicKey ?? null }));
  router.use(authenticate(env), rateLimit({ limit: 20, windowMs: 60000, keyGenerator: req => req.user.id }));
  router.post("/subscriptions", validate(z.strictObject({ endpoint, keys })), async (req, res) => {
    if (!settings) return res.status(503).json({ error: "Wicket notifications are unavailable." });
    await PushSubscription.updateOne({ endpoint: req.body.endpoint }, {
      $set: { keys: req.body.keys, userId: req.user.id }
    }, { upsert: true });
    res.status(201).json({ subscribed: true });
  });
  router.delete("/subscriptions", validate(z.strictObject({ endpoint })), async (req, res) => {
    await PushSubscription.deleteOne({ endpoint: req.body.endpoint, userId: req.user.id });
    res.json({ subscribed: false });
  });
  return router;
}
