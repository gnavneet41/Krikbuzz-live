import { afterEach, expect, test, vi } from "vitest";

import {
  act,
  cleanup,
  render,
  screen
} from "@testing-library/react";

import App from "../src/App.jsx";
import LiveMatch from "../src/components/LiveMatch.jsx";

const match = (overrides = {}) => ({
  matchId: "demo",
  gameNumber: 1,
  inningsInGame: 1,
  innings: 1,
  totalRuns: 12,
  wickets: 1,
  legalBalls: 6,
  overs: "1.0",
  oversPerInnings: 20,
  runRate: 12,
  lastSeq: 6,
  target: null,
  inningsComplete: false,
  updatedAt: new Date().toISOString(),
  ...overrides
});

const ball = {
  seq: 6,
  innings: 1,
  over: 1,
  ball: 6,
  runs: 4,
  batRuns: 4,
  isLegal: true,
  extraType: "none",
  isWicket: false
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function stub(matchData, balls = [ball]) {
  return vi.fn(async url => {
    if (url.endsWith("/health")) {
      return json({
        status: "ok",
        database: "connected"
      });
    }

    if (url.endsWith("/matches")) {
      return json({
        matches: matchData
      });
    }

    return json({ balls });
  });
}

test("homepage renders live scoreboard", async () => {
  vi.stubGlobal("fetch", stub([match()]));

  render(<App />);

  expect(
    screen.getByRole("heading", {
      name: "Match centre"
    })
  ).toBeTruthy();

  await screen.findByText("12/1");

  expect(
    screen.getByText("Latest sequence #6")
  ).toBeTruthy();

  expect(screen.getByText("4")).toBeTruthy();

  await screen.findByText(
    "API online · Database connected"
  );
});

test("polling updates score automatically", async () => {
  vi.useFakeTimers();

  let current = match();

  vi.stubGlobal(
    "fetch",
    vi.fn(async url =>
      url.endsWith("/matches")
        ? json({ matches: [current] })
        : json({ balls: [ball] })
    )
  );

  render(<LiveMatch />);

  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });

  expect(screen.getByText("12/1")).toBeTruthy();

  current = match({
    totalRuns: 16,
    lastSeq: 7
  });

  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });

  expect(screen.getByText("16/1")).toBeTruthy();

  expect(
    screen.getByText("Latest sequence #7")
  ).toBeTruthy();
});

test("empty match is shown explicitly", async () => {
  vi.stubGlobal("fetch", stub([]));

  render(<LiveMatch />);

  await screen.findByText(
    "Waiting for the demo match to start."
  );
});

test("failed refresh retains score and retries", async () => {
  vi.useFakeTimers();

  let fail = false;

  vi.stubGlobal(
    "fetch",
    vi.fn(async url => {
      if (fail) {
        return json({}, 503);
      }

      return url.endsWith("/matches")
        ? json({ matches: [match()] })
        : json({ balls: [ball] });
    })
  );

  render(<LiveMatch />);

  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });

  fail = true;

  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });

  expect(screen.getByText("12/1")).toBeTruthy();

  expect(
    screen.getByText(
      "Showing the last successfully loaded score."
    )
  ).toBeTruthy();

  fail = false;

  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });

  expect(
    screen.queryByText(
      "Showing the last successfully loaded score."
    )
  ).toBeNull();
});

test("recent deliveries remain consistent with scoreboard", async () => {
  vi.stubGlobal(
    "fetch",
    stub(
      [match()],
      [
        ball,
        {
          ...ball,
          seq: 7,
          runs: 6,
          batRuns: 6
        }
      ]
    )
  );

  render(<LiveMatch />);

  await screen.findByText("12/1");

  expect(
    screen.queryByText("6", {
      selector: "li p"
    })
  ).toBeNull();
});

test("detects when delivery sequence stops progressing", async () => {
  vi.useFakeTimers();

  vi.stubGlobal("fetch", stub([match()]));

  render(<LiveMatch />);

  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });

  expect(
    screen.getByText("Live · Refreshes automatically")
  ).toBeTruthy();

  await act(async () => {
    await vi.advanceTimersByTimeAsync(12000);
  });

  expect(
    screen.getByText("Waiting for new deliveries…")
  ).toBeTruthy();
});