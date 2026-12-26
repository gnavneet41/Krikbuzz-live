import { listMatches, getBalls, appendBall, DEMO_MATCH_ID } from "../services/matchService.js";
import { ApiError } from "../utils/ApiError.js";

function integerQuery(value, fallback, min, max) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    throw new ApiError(400, "Invalid pagination parameter", "INVALID_INPUT");
  }
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw new ApiError(400, "Invalid pagination parameter", "INVALID_INPUT");
  }
  return n;
}

export async function matches(req, res) {
  res.json({ matches: await listMatches() });
}

export async function balls(req, res) {
  const since = integerQuery(req.query.since, 0, 0, Number.MAX_SAFE_INTEGER);
  const limit = integerQuery(req.query.limit, undefined, 1, 1000);
  res.json(await getBalls(req.params.id, since, limit));
}

export async function simulate(req, res) {
  if (req.params.id !== DEMO_MATCH_ID) throw new ApiError(404, "Match not found", "MATCH_NOT_FOUND");
  res.json(await appendBall(req.params.id));
}
