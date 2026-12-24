const extraTypes = ["none", "wide", "no-ball", "bye", "leg-bye"];
const isInt = value => Number.isSafeInteger(value) && value >= 0;

export function formatOvers(legalBalls) {
  if (!isInt(legalBalls)) throw new Error("Invalid legal ball count");
  return Math.floor(legalBalls / 6) + "." + legalBalls % 6;
}

export function runRate(runs, legalBalls) {
  if (!isInt(runs) || !isInt(legalBalls)) throw new Error("Invalid score");
  return legalBalls ? Number((runs * 6 / legalBalls).toFixed(2)) : 0;
}

// Return a fresh innings state only after the previous innings is complete.
export function prepareInnings(match) {
  if (!match.inningsComplete) return { ...match };
  return {
    ...match, innings: match.innings + 1,
    target: match.innings % 2 === 1 ? match.totalRuns + 1 : null,
    totalRuns: 0, wickets: 0, legalBalls: 0, overRuns: 0,
    overStarted: false, freeHit: false, inningsComplete: false, endReason: null
  };
}

export function calculateDelivery(match, outcome) {
  if (match.inningsComplete) throw new Error("Prepare next innings first");
  let { batRuns, extras } = outcome;
  const { extraType, isWicket } = outcome;
  if (!isInt(batRuns) || !isInt(extras) || !extraTypes.includes(extraType) ||
    typeof isWicket !== "boolean") throw new Error("Invalid delivery");
  const isLegal = extraType !== "wide" && extraType !== "no-ball";
  if ((extraType === "none" && extras !== 0) ||
    (extraType !== "none" && extras < 1) ||
    (["wide", "bye", "leg-bye"].includes(extraType) && batRuns !== 0) ||
    (isWicket && (!isLegal || match.freeHit || batRuns + extras !== 0))) {
    throw new Error("Invalid runs or dismissal");
  }
  // Running ends when the winning run is completed. Generated fours/sixes are
  // boundaries; their full allowance counts unless a preceding penalty wins.
  if (match.target != null) {
    const needed = match.target - match.totalRuns;
    if (needed <= 0) throw new Error("Chase already complete");
    if (extras >= needed) {
      extras = needed;
      batRuns = 0;
    } else if (batRuns !== 4 && batRuns !== 6) {
      batRuns = Math.min(batRuns, needed - extras);
    }
  }
  const runs = batRuns + extras;
  const legalBalls = match.legalBalls + Number(isLegal);
  const totalRuns = match.totalRuns + runs;
  const wickets = match.wickets + Number(isWicket);
  const over = Math.floor(match.legalBalls / 6) + 1;
  const ball = match.legalBalls % 6 + 1;
  const overComplete = isLegal && legalBalls % 6 === 0;
  const overRuns = match.overRuns + runs;
  const nextFreeHit = extraType === "no-ball" || (match.freeHit && !isLegal);
  let endReason = null;
  if (match.target !== null && match.target !== undefined && totalRuns >= match.target) endReason = "target-reached";
  else if (wickets === 10) endReason = "all-out";
  else if (legalBalls === match.oversPerInnings * 6) endReason = "overs-complete";
  const inningsComplete = endReason !== null;
  const seq = match.lastSeq + 1;
  if (!Number.isSafeInteger(seq)) throw new Error("Sequence limit exceeded");

  return {
    delivery: {
      matchId: match.matchId, seq, innings: match.innings, over, ball, target: match.target ?? null,
      batRuns, extras, extraType, runs, isLegal, isWicket, wickets, totalRuns, legalBalls,
      overRuns, overComplete, isFreeHit: !!match.freeHit, nextFreeHit: !!nextFreeHit,
      inningsComplete, endReason
    },
    state: {
      innings: match.innings, lastSeq: seq, target: match.target ?? null, totalRuns, wickets, legalBalls,
      overRuns: overComplete ? 0 : overRuns, overStarted: !overComplete,
      freeHit: !!nextFreeHit, inningsComplete, endReason
    }
  };
}
