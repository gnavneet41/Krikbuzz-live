import { Match } from "../models/Match.js";
import { Ball } from "../models/Ball.js";
import { statsAt } from "./inningsStats.js";
import { ApiError } from "../utils/ApiError.js";
import { formatOvers, runRate } from "../simulator/scoreCalculator.js";

// Callers validate the structured response before using it.
async function structured(env, instruction, input, schema, timeout) {
  if (!env.GEMINI_API_KEY) throw new Error("Gemini unavailable");
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" +
    env.GEMINI_MATCH_MODEL + ":generateContent", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(env.GEMINI_MATCH_TIMEOUT_MS ?? timeout),
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instruction }] },
      contents: [{ role: "user", parts: [{ text: JSON.stringify(input) }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: schema }
    })
  });
  if (!response.ok) {
    const error = new Error("Gemini unavailable");
    error.status = response.status;
    if (response.status === 429) {
      const data = await response.json().catch(() => ({}));
      const hint = data.error?.details?.find(detail => detail.retryDelay)?.retryDelay;
      error.retryMs = 1000 * (Number(response.headers.get("retry-after")) || parseFloat(hint) || 30);
    }
    throw error;
  }
  const data = await response.json();
  const candidate = data.candidates?.[0];
  if (data.promptFeedback?.blockReason || candidate?.finishReason !== "STOP") throw new Error("Incomplete response");
  const parts = candidate.content?.parts?.filter(part => !part.thought);
  if (parts?.length !== 1) throw new Error("Incomplete response");
  return JSON.parse(parts[0].text);
}

export async function choose(env, instruction, input, choices) {
  const value = await structured(env, instruction, input, { type: "STRING", enum: choices }, 6000);
  if (!choices.includes(value)) throw new Error("Unexpected response");
  return value;
}

export function inningsHighlightOptions(ball) {
  const stats = ball.stats;
  if (!ball.inningsComplete || !stats) return [];
  const biggest = stats.overs.reduce((best, over) => !best || over.runs > best.runs ? over : best, null);
  return [
    "Innings " + ball.innings + " finished at " + ball.totalRuns + "/" + ball.wickets +
      " in " + formatOvers(ball.legalBalls) + " overs.",
    "The batting side hit " + stats.all.fours + " fours and " + stats.all.sixes + " sixes.",
    "The innings run rate was " + stats.all.rate + " per over.",
    ...(biggest ? ["The highest-scoring over was over " + biggest.over + " with " + biggest.runs + " runs."] : []),
    ...(stats.chase ? [stats.chase.needed ? "The chase ended " + stats.chase.needed + " runs short of the target."
      : "The batting side reached its target of " + stats.chase.target + "."] : [])
  ];
}

function commentaryFacts(ball) {
  const outcome = [];
  const context = [];
  const runs = n => n + (n === 1 ? " run" : " runs");
  if (ball.isWicket) outcome.push("The batting side loses a wicket", "A wicket falls with no run added");
  else if (ball.extraType !== "none") {
    outcome.push("A " + ball.extraType + " adds " + runs(ball.runs) + " to the total");
    if (ball.batRuns) context.push(runs(ball.batRuns) + " came off the bat");
    if (!ball.isLegal) context.push("another delivery is due in this over");
  } else if (!ball.runs) outcome.push("A dot ball keeps the score unchanged", "No run comes from this delivery");
  else if (ball.runs === 1) outcome.push("A single keeps the scoreboard moving", "One more for the batting side");
  else outcome.push("The batting side adds " + runs(ball.runs), runs(ball.runs) + " come off the bat");
  if (ball.nextFreeHit) context.push("the next delivery is a free hit");
  if (ball.overComplete) context.push("that closes the over with " + runs(ball.overRuns));
  else context.push("the over has yielded " + runs(ball.overRuns) + " so far");
  if (ball.inningsComplete) context.push("the innings ends on " + ball.totalRuns + "/" + ball.wickets);
  else if (ball.target != null) context.push("the chase needs " + Math.max(0, ball.target - ball.totalRuns) + " more");
  context.push("the score stands at " + ball.totalRuns + "/" + ball.wickets);
  const stats = ball.stats;
  if (ball.isFreeHit) context.push("this was a free hit");
  if (ball.batRuns === 4 || ball.batRuns === 6) outcome.push(ball.batRuns === 4 ? "Four off the bat" : "Six off the bat");
  if (stats) {
    context.push(stats.all.legal + " legal balls have been bowled", "the scoring rate is " + stats.all.rate + " per over",
      "the last deliveries read " + stats.recent.join(", "));
    if (stats.dots >= 2) context.push(stats.dots + " consecutive deliveries have been dots");
    if (stats.boundaries >= 2) context.push(stats.boundaries + " boundaries in succession");
    if (stats.recentWickets) context.push(stats.recentWickets + " wickets in the last " + stats.recent.length + " deliveries");
    for (const moment of stats.moments.filter(m => m.seq === ball.seq)) context.push(moment.text);
    if (stats.chase?.required > 0) context.push(stats.chase.needed + " needed from " + stats.remaining + " legal balls at " + stats.chase.required + " per over");
    if (stats.requiredRateChange) context.push("the required rate has " + (stats.requiredRateChange > 0 ? "risen" : "fallen") + " to " + stats.chase.required);
    if (ball.overComplete && stats.delta != null) context.push(stats.trend.toLowerCase());
  }
  const analysis = [];
  if (ball.overComplete && stats) {
    const over = stats.overs.at(-1);
    analysis.push("Over " + over.over + " produced " + over.runs + " runs and " + over.wickets + " wickets.",
      over.dots + " legal dots and " + (over.fours + over.sixes) + " boundaries in the over.");
    if (stats.delta != null) analysis.push("Over " + over.over + ": " + stats.trend + ".");
    if (stats.completed >= 3) analysis.push("The last three overs went for " + stats.last3.runs + " at " + stats.last3.rate + " per over.");
  }
  return { seq: ball.seq, outcome, context, analysis, highlights: inningsHighlightOptions(ball) };
}

export async function generateCommentary(env, balls) {
  const facts = balls.map(commentaryFacts);
  const rows = await structured(env, "For each delivery combine the most informative outcome and context. Prefer streaks, milestones and chase pressure. Choose zero-based indices from that delivery's lists. For a completed over select an analysis index, otherwise -1. If the highlights list is populated, select exactly three distinct highlight indices, ordered by importance. Otherwise return an empty highlights list.",
    facts, { type: "ARRAY", items: { type: "OBJECT", required: ["seq","outcome","context","analysis"],
      properties: { seq: { type: "INTEGER" }, outcome: { type: "INTEGER" }, context: { type: "INTEGER" },
        analysis: { type: "INTEGER" }, highlights: { type: "ARRAY", items: { type: "INTEGER" }, maxItems: 3 } } } }, 12000);
  if (!Array.isArray(rows)) throw new Error("Invalid commentary response");
  return facts.map(f => {
    const matches = rows.filter(row => row?.seq === f.seq);
    const r = matches[0];
    if (matches.length !== 1 || ![r.outcome,r.context,r.analysis].every(Number.isInteger) ||
        !f.outcome[r.outcome] || !f.context[r.context] || (f.analysis.length ? !f.analysis[r.analysis] : r.analysis !== -1)) return null;
    const highlights = Array.isArray(r.highlights) && r.highlights.length === 3 &&
      new Set(r.highlights).size === 3 && r.highlights.every(index => Number.isInteger(index) && f.highlights[index])
      ? r.highlights.map(index => f.highlights[index]) : undefined;
    return { text: f.outcome[r.outcome] + "; " + f.context[r.context] + ".", analysis: f.analysis[r.analysis], highlights };
  });
}

export function initialLine(ball) {
  return { matchId: ball.matchId, seq: ball.seq, innings: ball.innings, over: ball.over,
    badge: ball.isWicket ? "W" : ball.extraType !== "none" ? ball.extraType : String(ball.runs),
    source: "fallback", status: "pending", text: linesFor(ball)[0] };
}

export function linesFor(ball) {
  const runs = ball.runs + (ball.runs === 1 ? " run" : " runs");
  const outcome = ball.isWicket ? "Wicket" : ball.runs === 0 ? "Dot ball" : runs;
  const extra = ball.extraType === "none" ? "" : " (" + ball.extraType + ")";
  const score = ball.totalRuns + "/" + ball.wickets;
  return [outcome + extra + ". The score is " + score + ".",
    "Innings " + ball.innings + ", delivery #" + ball.seq + " — " + outcome + extra + ", taking the score to " + score + "."];
}

const topics = {
  topScorer: /^(?:who (?:is|has been) (?:the )?)?(?:top|highest) (?:run[- ]?)?scorer(?: (?:in |of )?(?:this |the )?(?:match|innings))?$/,
  required: /^(?:what(?:'s| is) (?:the )?)?required run rate$/,
  needed: /^(?:how many )?runs (?:are )?(?:required|needed)(?: to win)?$/,
  remaining: /^(?:(?:how many )?(?:legal )?(?:balls|deliveries) (?:are )?(?:left|remaining)|remaining (?:legal )?(?:balls|deliveries))$/,
  three: /^(?:how many runs (?:in|from) (?:the )?)?last (?:3|three) overs$/,
  five: /^(?:how many runs (?:in|from) (?:the )?)?last (?:5|five) overs$/,
  expensive: /^(?:(?:which|what) (?:was|is) the )?most expensive over$/,
  economical: /^(?:(?:which|what) (?:was|is) the )?most economical over$/,
  boundaries: /^(?:how many |total )?boundaries(?: this innings)?$/,
  recentWickets: /^(?:recent wickets|how many wickets in the last (?:six|6) (?:deliveries|balls))$/,
  streak: /^(?:current )?dot[- ]ball streak$/,
  momentum: /^(?:match |scoring )?momentum$/,
  summary: /^(?:give me a )?(?:match|innings) summary$/,
  score: /^(?:(?:what is|what's|show me|tell me) )?(?:the )?(?:current )?score(?: now)?$/,
  wickets: /^(?:how many wickets(?: have fallen| so far)?|(?:current )?wickets)$/,
  overs: /^(?:how many overs(?: have been bowled)?|(?:current )?overs)$/,
  rate: /^(?:(?:what is|what's) )?(?:the )?(?:current )?run rate$/,
  last: /^(?:what happened (?:on|off) the last (?:ball|delivery)|last (?:ball|delivery))$/,
  extras: /^(?:how many extras(?: (?:in )?this innings)?|extras(?: this innings)?)$/
};

export async function askMatch(matchId, question, env) {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) throw new ApiError(404, "Match not found", "MATCH_NOT_FOUND");
  const normalized = question.toLowerCase().replace(/[?.!]+$/, "").replaceAll("’", "'").replace(/\s+/g, " ").trim();
  const short = normalized.replace(/^(?:please )?(?:show me |tell me |what is |what's )(?:the )?/, "");
  const expected = Object.keys(topics).find(key => topics[key].test(normalized) || topics[key].test(short));
  const refuse = () => new ApiError(422, "Try a top scorer, innings, over, chase or momentum question.", "UNSUPPORTED_QUESTION");
  if (!expected) throw refuse();
  let intent;
  try {
    intent = await choose(env, "Identify the cricket statistic requested. Use unsupported for ambiguous or unrelated questions.",
      question, [...Object.keys(topics), "unsupported"]);
  } catch { throw new ApiError(503, "Match questions are temporarily unavailable.", "AI_UNAVAILABLE"); }
  if (intent !== expected) throw refuse();
  const scope = { matchId, innings: match.innings, seq: { $lte: match.lastSeq } };
  let answer;
  const unavailable = () => new ApiError(422, "This statistic is unavailable at this point in the innings.", "STAT_UNAVAILABLE");
  switch (intent) {
    case "topScorer": {
      const inningsOnly = normalized.endsWith("innings");
      const cards = [match.playerCard];
      if (!inningsOnly && match.innings % 2 === 0) cards.push(match.firstInningsCard);
      if (!match.lastSeq || cards.some(card => !card?.batters?.length)) throw unavailable();
      const batters = cards.flatMap(card => card.batters.filter(batter => batter.runs > 0 || batter.legalBalls > 0));
      if (!batters.length) throw unavailable();
      const highest = Math.max(...batters.map(batter => batter.runs));
      const names = batters.filter(batter => batter.runs === highest).map(batter => batter.name);
      answer = names.join(", ") + " — " + highest + (highest === 1 ? " run" : " runs") +
        (names.length > 1 ? " each" : "") + (inningsOnly ? " this innings." : " in this match.");
      break;
    }
    case "score": answer = "The score is " + match.totalRuns + "/" + match.wickets + "."; break;
    case "wickets": answer = "Wickets lost: " + match.wickets + "."; break;
    case "overs": answer = "Overs bowled: " + formatOvers(match.legalBalls) + "."; break;
    case "rate": answer = "Run rate: " + runRate(match.totalRuns, match.legalBalls) + " runs per over."; break;
    case "last": {
      const ball = await Ball.findOne({ matchId, seq: match.lastSeq }).lean();
      answer = ball ? linesFor(ball)[0] : "No delivery has been recorded yet.";
      break;
    }
    case "extras": {
      const [row] = await Ball.aggregate([{ $match: scope }, { $group: { _id: null, runs: { $sum: "$extras" } } }]);
      answer = "Extras this innings: " + (row?.runs ?? 0) + ".";
      break;
    }
    default: {
      const s = await statsAt(matchId, match.innings, match.lastSeq, match.oversPerInnings);
      if (intent === "remaining") answer = "Legal balls remaining in play: " + (match.inningsComplete ? 0 : s.remaining) + ".";
      if (intent === "required" || intent === "needed") {
        if (!s.chase || (intent === "required" && s.chase.required == null)) throw unavailable();
        answer = intent === "required" ? "Required rate: " + s.chase.required + " per over." : "Runs needed: " + s.chase.needed + ".";
      }
      if (intent === "three" || intent === "five") {
        const n = intent === "three" ? 3 : 5;
        if (s.completed < n) throw unavailable();
        const window = n === 3 ? s.last3 : s.last5;
        answer = "Last " + n + " completed overs: " + window.runs + " runs, " + window.wickets + " wickets.";
      }
      if (intent === "expensive" || intent === "economical") {
        const eligible = s.overs.filter(o => o.complete);
        if (!eligible.length) throw unavailable();
        const best = Math[intent === "expensive" ? "max" : "min"](...eligible.map(o => o.runs));
        answer = "Completed over(s) " + eligible.filter(o => o.runs === best).map(o => o.over).join(", ") + ": " + best + " runs.";
      }
      if (intent === "boundaries") answer = s.all.fours + " fours and " + s.all.sixes + " sixes.";
      if (intent === "recentWickets") answer = s.recentWickets + " wickets in the last " + s.recent.length + " deliveries.";
      if (intent === "streak") answer = s.dots + " consecutive dot balls.";
      if (intent === "momentum") answer = s.trend + ". Current rate: " + s.all.rate + ".";
      if (intent === "summary") answer = "Innings " + match.innings + ": " + match.totalRuns + "/" + match.wickets + " in " + formatOvers(match.legalBalls) + " overs at " + s.all.rate + " per over.";
    }
  }
  return { answer, innings: match.innings, seq: match.lastSeq };
}
