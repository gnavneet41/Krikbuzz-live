import { describe, expect, test } from "vitest";
import { calculateDelivery, prepareInnings, formatOvers, runRate } from "../src/simulator/scoreCalculator.js";
import { generateBall } from "../src/simulator/ballGenerator.js";

const initial = (overrides = {}) => ({
  matchId: "demo", innings: 1, lastSeq: 0, totalRuns: 0, wickets: 0,
  legalBalls: 0, overRuns: 0, overStarted: false, oversPerInnings: 20,
  freeHit: false, target: null, inningsComplete: false, endReason: null, ...overrides
});
const outcome = (batRuns = 0, extras = 0, extraType = "none", isWicket = false) =>
  ({ batRuns, extras, extraType, isWicket });
const dot = outcome();

describe("score calculations", () => {
  test("overs are cricket notation rather than decimals", () => {
    expect([0, 5, 6, 10, 17, 18, 120].map(formatOvers)).toEqual(["0.0","0.5","1.0","1.4","2.5","3.0","20.0"]);
    expect(runRate(45, 27)).toBe(10);
    expect(runRate(25, 10)).toBe(15);
    expect(runRate(3, 0)).toBe(0);
    expect(runRate(1, 7)).toBe(0.86);
  });
  test("normal bat runs add runs and a legal ball", () => {
    const { delivery, state } = calculateDelivery(initial(), outcome(4));
    expect(delivery).toMatchObject({ seq: 1, over: 1, ball: 1, runs: 4, extras: 0, isLegal: true });
    expect(state).toMatchObject({ totalRuns: 4, legalBalls: 1, overRuns: 4, overStarted: true });
  });
  test("wide repeats next legal slot and counts toward over runs", () => {
    const state = initial({ legalBalls: 5, totalRuns: 8, overRuns: 8, lastSeq: 5 });
    const wide = calculateDelivery(state, outcome(0, 2, "wide"));
    expect(wide.delivery).toMatchObject({ seq: 6, over: 1, ball: 6, isLegal: false, runs: 2 });
    expect(wide.state).toMatchObject({ legalBalls: 5, totalRuns: 10, overRuns: 10, overStarted: true });
    const next = calculateDelivery({ ...state, ...wide.state }, dot);
    expect(next.delivery).toMatchObject({ seq: 7, over: 1, ball: 6, overComplete: true, overRuns: 10 });
    expect(next.state).toMatchObject({ legalBalls: 6, overStarted: false, overRuns: 0 });
  });
  test("no-ball adds extra and bat runs, then free hit survives a wide", () => {
    const nb = calculateDelivery(initial(), outcome(4, 1, "no-ball"));
    expect(nb.delivery).toMatchObject({ runs: 5, isLegal: false, legalBalls: 0, nextFreeHit: true });
    const wide = calculateDelivery({ ...initial(), ...nb.state }, outcome(0, 1, "wide"));
    expect(wide.delivery).toMatchObject({ isFreeHit: true, nextFreeHit: true, ball: 1 });
    expect(() => calculateDelivery({ ...initial(), ...wide.state }, outcome(0, 0, "none", true))).toThrow();
    const next = calculateDelivery({ ...initial(), ...wide.state }, outcome(1));
    expect(next.delivery).toMatchObject({ isFreeHit: true, nextFreeHit: false, legalBalls: 1, totalRuns: 7 });
  });
  test.each(["bye", "leg-bye"])("%s adds extras and consumes a legal delivery", type => {
    const result = calculateDelivery(initial(), outcome(0, 2, type));
    expect(result.delivery).toMatchObject({ batRuns: 0, extras: 2, runs: 2, isLegal: true, legalBalls: 1 });
  });
  test("first delivery in new over, including wide, locks over", () => {
    const result = calculateDelivery(initial({ legalBalls: 6 }), outcome(0, 1, "wide"));
    expect(result.delivery).toMatchObject({ over: 2, ball: 1, overComplete: false });
    expect(result.state.overStarted).toBe(true);
  });
  test("ten wickets ends innings; reset preserves sequence and sets chase target", () => {
    const first = initial({ lastSeq: 79, totalRuns: 98, legalBalls: 70, wickets: 9 });
    const result = calculateDelivery(first, outcome(0, 0, "none", true));
    expect(result.state).toMatchObject({ lastSeq: 80, wickets: 10, inningsComplete: true, endReason: "all-out" });
    const next = prepareInnings({ ...first, ...result.state });
    expect(next).toMatchObject({ innings: 2, target: 99, totalRuns: 0, legalBalls: 0, wickets: 0, lastSeq: 80 });
    expect(calculateDelivery(next, dot).delivery).toMatchObject({ seq: 81, innings: 2, over: 1, ball: 1 });
  });
  test("120th legal ball ends T20 innings but wide on 119 does not", () => {
    const before = initial({ legalBalls: 119, lastSeq: 125 });
    const wide = calculateDelivery(before, outcome(0, 1, "wide"));
    expect(wide.state.inningsComplete).toBe(false);
    const last = calculateDelivery({ ...before, ...wide.state }, dot);
    expect(last.state).toMatchObject({ legalBalls: 120, endReason: "overs-complete", inningsComplete: true });
  });
  test("chase finishes early and next simulated game starts without sequence reset", () => {
    const chase = initial({ innings: 2, target: 15, totalRuns: 12, lastSeq: 200 });
    const result = calculateDelivery(chase, outcome(4));
    expect(result.state).toMatchObject({ totalRuns: 16, inningsComplete: true, endReason: "target-reached" });
    expect(prepareInnings({ ...chase, ...result.state })).toMatchObject({ innings: 3, target: null, totalRuns: 0, lastSeq: 201 });
  });
  test("winning running runs stop at target; full boundary counts unless penalty wins first", () => {
    const state = initial({ innings: 2, target: 10, totalRuns: 9 });
    expect(calculateDelivery(state, outcome(3)).delivery.runs).toBe(1);
    expect(calculateDelivery(state, outcome(4)).delivery.runs).toBe(4);
    expect(calculateDelivery(state, outcome(4, 1, "no-ball")).delivery).toMatchObject({ runs: 1, batRuns: 0, extras: 1, isLegal: false });
    expect(calculateDelivery(state, outcome(0, 2, "wide")).delivery.runs).toBe(1);
  });
  test("rejects invalid extras, unsupported wicket and negative runs", () => {
    for (const value of [outcome(-1), outcome(0, 0, "wide"), outcome(1, 1, "bye"), outcome(0, 1, "wide", true), outcome(0, 1, "none")]) {
      expect(() => calculateDelivery(initial(), value)).toThrow();
    }
  });
  test("generator produces valid outcomes, including all extra types", () => {
    const types = new Set();
    for (let i = 0; i < 100; i++) {
      const generated = generateBall(initial(), () => (i + 0.5) / 100);
      types.add(generated.extraType);
      expect(() => calculateDelivery(initial(), generated)).not.toThrow();
    }
    expect(types).toEqual(new Set(["none","wide","no-ball","bye","leg-bye"]));
  });
});
