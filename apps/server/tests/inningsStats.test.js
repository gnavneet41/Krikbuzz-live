import { expect, test } from "vitest";
import { inningsStats, overSummary } from "../src/services/inningsStats.js";
import { calculateDelivery } from "../src/simulator/scoreCalculator.js";

function innings(outcomes, overrides = {}) {
  let state = { matchId: "demo", innings: 1, lastSeq: 0, wickets: 0, legalBalls: 0,
    totalRuns: 0, overRuns: 0, oversPerInnings: 20, target: null, ...overrides };
  return outcomes.map(outcome => {
    const { state: next, delivery } = calculateDelivery(state, { batRuns: 0, extras: 0,
      extraType: "none", isWicket: false, ...outcome });
    state = { ...state, ...next };
    return delivery;
  });
}
test("counts all extras and boundaries, and completes an over on the sixth legal ball", () => {
  const rows = innings([{ extras: 1, extraType: "wide" }, { batRuns: 4, extras: 1, extraType: "no-ball" },
    {}, {}, {}, { isWicket: true }, { batRuns: 6 }, { batRuns: 1 }]);
  const partial = inningsStats(rows.slice(0,-1),20);
  expect(partial.completed).toBe(0);
  const s = inningsStats(rows,20);
  expect(overSummary(s)).toMatchObject({ runs: 13, legal: 6, deliveries: 8, extras: 2, wickets: 1,
    dots: 4, fours: 1, sixes: 1, currentRate: 13, partial: false });
  expect(s.all).toMatchObject({ dotPct: 66.7, boundaryPct: 25, wicketPct: 12.5 });
});
test("counts milestone crossings once and compares completed three- and five-over windows", () => {
  const rows = innings(Array.from({length:30}, (_,i) => ({ batRuns: i < 12 ? 4 : 1 })));
  const s = inningsStats(rows,20);
  expect(s.moments.filter(m => m.text === "Team reaches 50")).toHaveLength(1);
  expect(s.moments.filter(m => m.text === "Back-to-back boundaries")).toHaveLength(1);
  expect(s.last3.rate).toBe(6);
  expect(s.last5.runs).toBe(66);
  expect(s.delta).toBe(0);
});
test("chase uses remaining legal balls; partial success, exhausted overs and all-out have defined rates", () => {
  const s = inningsStats(innings([{batRuns:2}], {target:10}),2);
  expect(s.chase).toMatchObject({ remaining:11, needed:8, required:4.36 });
  const won = inningsStats(innings([{extraType:"wide",extras:1}],{target:1}),2);
  expect(won.chase).toMatchObject({ needed:0, required:0, position:"Target reached" });
  expect(overSummary(won)).toMatchObject({ partial:true, legal:0, extras:1 });
  const lost = inningsStats(innings(Array(6).fill({}),{target:2,oversPerInnings:1}),1);
  expect(lost.chase).toMatchObject({remaining:0, required:null, position:"Chase ended"});
  const out = inningsStats(innings([{isWicket:true}],{target:2,wickets:9}),2);
  expect(out.chase.required).toBeNull();
});
