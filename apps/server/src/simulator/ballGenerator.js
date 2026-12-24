// Ordinary aggregate T20 outcomes. A wicket here represents a legal dot-ball dismissal.
const outcomes = [
  [28, 0, 0, "none", false], [28, 1, 0, "none", false],
  [9, 2, 0, "none", false], [1, 3, 0, "none", false],
  [13, 4, 0, "none", false], [7, 6, 0, "none", false],
  [5, 0, 0, "none", true], [4, 0, 1, "wide", false],
  [1, 0, 2, "wide", false], [1, 0, 1, "no-ball", false],
  [1, 4, 1, "no-ball", false], [1, 0, 1, "bye", false],
  [1, 0, 1, "leg-bye", false]
];

export function generateBall(match, random = Math.random) {
  let pick = random() * 100;
  for (const [weight, batRuns, extras, extraType, isWicket] of outcomes) {
    pick -= weight;
    if (pick < 0) return { batRuns, extras, extraType, isWicket: isWicket && !match.freeHit };
  }
  return { batRuns: 0, extras: 0, extraType: "none", isWicket: false };
}
