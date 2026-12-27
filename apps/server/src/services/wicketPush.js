import { generateRequestDetails } from "web-push";
import { PushSubscription } from "../models/PushSubscription.js";

export function pushSettings(env) {
  const { VAPID_SUBJECT: subject, VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = env;
  if (!subject || !publicKey || !privateKey) return null;
  return { subject, publicKey, privateKey };
}

export function validPushEndpoint(endpoint) {
  try {
    const url = new URL(endpoint);
    const allowed = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"];
    return url.protocol === "https:" && !url.port && !url.username && !url.password && !url.hash &&
      (allowed.includes(url.hostname) || url.hostname.endsWith(".notify.windows.com") ||
        url.hostname.endsWith(".push.apple.com"));
  } catch {
    return false;
  }
}

export function startWicketPush(env, events) {
  const vapidDetails = pushSettings(env);
  if (!vapidDetails || !env.MONGODB_URI) return () => {};
  let running = false;
  let stopped = false;
  let pending;

  async function notify(subscription, ball) {
    if (!validPushEndpoint(subscription.endpoint)) return;
    try {
      const payload = JSON.stringify({ seq: ball.seq, text: "Wicket! The score is " + ball.totalRuns + "/" + ball.wickets + "." });
      const { endpoint, headers, body } = generateRequestDetails(subscription, payload, {
        TTL: 30, topic: "demo-wicket", vapidDetails
      });
      const response = await fetch(endpoint, {
        method: "POST", headers, body, redirect: "error", signal: AbortSignal.timeout(5000)
      });
      if (response.status === 404 || response.status === 410) {
        await PushSubscription.deleteOne({ _id: subscription._id, "keys.auth": subscription.keys.auth });
      }
    } catch {
      // A single device failure must never block the match feed or other devices.
    }
  }

  async function drain() {
    running = true;
    try {
      while (!stopped && pending) {
        const ball = pending;
        pending = undefined;
        const subscriptions = PushSubscription.find().lean().cursor();
        try {
          await subscriptions.eachAsync(sub => stopped ? undefined : notify(sub, ball), { parallel: 16 });
        } finally {
          await subscriptions.close();
        }
      }
    } catch {
      console.warn("Wicket notification delivery unavailable.");
    } finally {
      running = false;
    }
  }

  function enqueue(ball) {
    if (!ball.isWicket || ball.matchId !== "demo") return;
    pending = ball;
    if (!running) void drain();
  }
  events.on("ball", enqueue);
  return () => {
    stopped = true;
    events.off("ball", enqueue);
  };
}
