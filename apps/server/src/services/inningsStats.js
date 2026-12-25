import { Ball } from "../models/Ball.js";
import { runRate } from "../simulator/scoreCalculator.js";

const percent = (count, denominator) => denominator ? Math.round(1000 * count / denominator) / 10 : 0;
function totals(overs) {
  const total = { runs: 0, legal: 0, deliveries: 0, dots: 0, wickets: 0, fours: 0, sixes: 0, extras: 0 };
  for (const over of overs) for (const key of Object.keys(total)) total[key] += over[key];
  return { ...total, rate: runRate(total.runs, total.legal), dotPct: percent(total.dots, total.legal),
    boundaryPct: percent(total.fours + total.sixes, total.deliveries), wicketPct: percent(total.wickets, total.deliveries) };
}

export function inningsStats(rows, limit) {
  const overs = [], moments = [];
  let dots = 0, boundaries = 0;
  for (const b of rows) {
    let over = overs.at(-1);
    if (over?.over !== b.over) {
      over = { over: b.over, runs: 0, wickets: 0, legal: 0, deliveries: 0, dots: 0, fours: 0, sixes: 0, extras: 0 };
      overs.push(over);
    }
    const dot = b.isLegal && b.runs === 0;
    const boundary = b.batRuns === 4 || b.batRuns === 6;
    dots = dot ? dots + 1 : 0;
    boundaries = boundary ? boundaries + 1 : 0;
    over.runs += b.runs; over.wickets += Number(b.isWicket); over.legal += Number(b.isLegal);
    over.deliveries++; over.dots += Number(dot); over.extras += b.extras;
    over.fours += Number(b.batRuns === 4); over.sixes += Number(b.batRuns === 6);
    over.complete = b.overComplete; over.seq = b.seq;
    const note = text => moments.push({ seq: b.seq, text });
    for (const n of [50,100,150,200]) if (b.totalRuns - b.runs < n && b.totalRuns >= n) note("Team reaches " + n);
    if (b.isWicket) note("Wicket " + b.wickets);
    if (dots === 3) note("Three consecutive dot balls");
    if (boundaries === 2) note("Back-to-back boundaries");
    if (over.complete && over.runs >= 15) note(over.runs + "-run over");
    if (b.inningsComplete) note(b.endReason === "target-reached" ? "Chase completed" : "Innings complete");
  }
  const b = rows.at(-1);
  const completed = overs.filter(o => o.complete);
  const recent = rows.slice(-6);
  const all = totals(overs);
  const last3 = totals(completed.slice(-3)), last5 = totals(completed.slice(-5));
  const previous = completed.at(-2);
  const last = completed.at(-1);
  const remaining = Math.max(0, limit * 6 - (b?.legalBalls ?? 0));
  let chase = null;
  if (b?.target != null) {
    const needed = Math.max(0, b.target - b.totalRuns);
    const required = !needed ? 0 : remaining && !b.inningsComplete ? runRate(needed, remaining) : null;
    chase = { target: b.target, needed, remaining, required, current: all.rate,
      position: !needed ? "Target reached" : b.inningsComplete || !remaining ? "Chase ended" :
        all.rate === required ? "On the required rate" : all.rate > required ? "Above the required rate" : "Below the required rate" };
  }
  const delta = last && previous ? last.runs - previous.runs : null;
  const trend = delta == null ? "Awaiting two completed overs" : delta === 0 ? "Level with the previous over" :
    Math.abs(delta) + (delta > 0 ? " more" : " fewer") + " runs than the previous over";
  const prior = rows.at(-2);
  let requiredRateChange = null;
  if (prior && chase?.required != null && !b.inningsComplete && prior.target != null) {
    const oldRate = runRate(Math.max(0, prior.target - prior.totalRuns), limit * 6 - prior.legalBalls);
    requiredRateChange = Math.round((chase.required - oldRate) * 100) / 100;
  }
  return { seq: b?.seq ?? 0, innings: b?.innings, overs, moments, all, last3, last5, completed: completed.length, requiredRateChange,
    delta, trend, chase, dots, boundaries, remaining, recent: recent.map(x => x.isWicket ? "W" : String(x.runs)),
    recentWickets: recent.filter(x => x.isWicket).length, partialEnd: !!b?.inningsComplete && !b.overComplete };
}

export function overSummary(s, analysis) {
  const over = s.overs.at(-1);
  if (!over || (!over.complete && !s.partialEnd)) return null;
  return { ...over, currentRate: s.all.rate, requiredRate: s.chase?.required ?? null,
    last3Rate: s.completed >= 3 ? s.last3.rate : null, comparison: over.complete ? s.delta : null, partial: s.partialEnd,
    analysis: analysis ?? (s.partialEnd ? "Innings ended mid-over." : "Over complete with " + over.runs + " runs.") };
}

export async function statsAt(matchId, innings, seq, oversPerInnings, session = null) {
  const rows = await Ball.find({ matchId, innings, seq: { $lte: seq } }).sort({ seq: 1 }).session(session).lean();
  return inningsStats(rows, oversPerInnings);
}
