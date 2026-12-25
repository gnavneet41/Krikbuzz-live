export const buckets = ["0-5", "6-10", "11+"];

// Innings numbers are global, just like the simulator's persisted ball records.
export function predictionWindow(match) {
  if (match.inningsComplete) return { innings: match.innings + 1, firstOver: 1 };
  return { innings: match.innings, firstOver: Math.floor(match.legalBalls / 6) + 1 + Number(!!match.overStarted) };
}

export function predictionPoints(bucket, runs) {
  const index = buckets.indexOf(bucket);
  if (index < 0 || !Number.isSafeInteger(runs) || runs < 0) throw new Error("Invalid prediction score");
  const actual = runs <= 5 ? 0 : runs <= 10 ? 1 : 2;
  return [10, 3, 0][Math.abs(index - actual)];
}
