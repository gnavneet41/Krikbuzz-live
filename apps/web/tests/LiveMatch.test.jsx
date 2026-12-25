import { afterEach, beforeEach, expect, test, vi } from "vitest";

import {
  act,
  cleanup,
  fireEvent,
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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

let sockets;
beforeEach(() => {
  sockets = [];
  vi.stubGlobal("WebSocket", class {
    constructor(url) { this.url = url; sockets.push(this); }
    close(code = 1000) { this.onclose?.({ code }); }
    receive(frame) { this.onmessage?.({ data: JSON.stringify(frame) }); }
  });
});

function stub(matchData, balls = [ball]) {
  return vi.fn(async url => {
    if (url.endsWith("/leaderboard")) return json({ matchId: "demo", seq: 6, entries: [] });
    if (url.endsWith("/chat")) return json({ messages: [] });
    if (url.endsWith("/commentary")) return json({ lines: [] });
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

test("renders sequence-linked fallback commentary and the verified answer", async () => {
  const fallback = stub([match()]);
  vi.stubGlobal("fetch", async (url, options) => url.endsWith("/ask")
    ? json({ answer: "The score is 12/1.", seq: 6, innings: 1 }) : fallback(url, options));
  render(<LiveMatch />);
  await screen.findByText("Waiting for the first commentary line.");
  act(() => sockets[0].receive({ type: "commentary", line: {
    matchId: "demo", seq: 6, text: "Dot ball. The score is 12/1.", source: "fallback"
  } }));
  expect(screen.getByText("Factual fallback")).toBeTruthy();
  act(() => sockets[0].receive({ type: "commentary", line: {
    matchId: "demo", seq: 6, text: "Verified line.", source: "gemini", status: "ready"
  } }));
  act(() => sockets[0].receive({ type: "commentary", line: {
    matchId: "demo", seq: 6, text: "Older fallback", source: "fallback", status: "pending"
  } }));
  expect(screen.getAllByText("Ball #6")).toHaveLength(1);
  expect(screen.getByText("Verified line.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Match question"), { target: { value: "What is the score?" } });
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
  await screen.findByText("The score is 12/1. (Innings 1, sequence #6)");
});

test("chat shares the prediction login, shows a rate limit and merges approved socket duplicates", async () => {
  const fallback = stub([match()]);
  vi.stubGlobal("fetch", async (url, options) => {
    if (url.endsWith("/login")) return json({ token: "test", user: { id: "1", name: "Ada", role: "fan" } });
    if (url.endsWith("/chat") && options.method === "POST") return json({ retryAfter: 2 }, 429);
    return fallback(url, options);
  });
  render(<LiveMatch />);
  await screen.findByText("No messages yet.");
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@example.test" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password1" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  fireEvent.change(await screen.findByLabelText("Message"), { target: { value: "Good over" } });
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  await screen.findByText(/Message limit reached/);
  expect(screen.getByRole("button", { name: "Send message" }).disabled).toBe(true);
  const frame = { type: "chat", message: { id: "1", matchId: "demo", name: "Ravi", message: "Nice shot", createdAt: new Date().toISOString() } };
  act(() => { sockets[0].receive(frame); sockets[0].receive(frame); });
  expect(screen.getAllByText("Nice shot")).toHaveLength(1);
});

test("applies live and replay frames once and resumes gaps from the contiguous cursor", async () => {
  vi.useFakeTimers();
  const fetchMock = stub([match()]);
  vi.stubGlobal("fetch", fetchMock);
  render(<LiveMatch />);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  const [first] = sockets;
  expect(first.url).toMatch(/ws\?matchId=demo&since=6$/);
  const frame = seq => ({ type: "ball", ball: {
    ...ball, matchId: "demo", seq, totalRuns: seq + 9, wickets: 1,
    legalBalls: seq, overs: "1.1", runRate: 12
  } });
  act(() => {
    first.receive({ type: "ready", since: 6 });
    first.receive(frame(7));
    first.receive(frame(7));
  });
  expect(screen.getByText("Connected")).toBeTruthy();
  expect(screen.getByText("16/1")).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  act(() => { first.receive(frame(9)); });
  expect(screen.getByText("Reconnecting")).toBeTruthy();
  expect(screen.getByText("Latest sequence #7")).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  const second = sockets[1];
  expect(second.url).toMatch(/since=7$/);
  act(() => {
    second.receive(frame(8));
    second.receive(frame(9));
    second.receive({ type: "ready", since: 9 });
  });
  expect(screen.getByText("18/1")).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(4);
  expect(fetchMock.mock.calls.filter(([url]) => !/\/(leaderboard|chat|commentary|intelligence)$/.test(url))).toHaveLength(2);
});

test("consecutive failures back off with jitter and unmount cancels the pending reconnect", async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.stubGlobal("fetch", stub([match()]));
  const { unmount } = render(<LiveMatch />);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  for (const [index, delay] of [375, 750, 1500].entries()) {
    act(() => sockets[index].close(1006));
    await act(async () => { await vi.advanceTimersByTimeAsync(delay - 1); });
    expect(sockets).toHaveLength(index + 1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(sockets).toHaveLength(index + 2);
  }
  act(() => sockets.at(-1).close(1006));
  unmount();
  await vi.advanceTimersByTimeAsync(30000);
  expect(sockets).toHaveLength(4);
});

test("empty match is shown explicitly", async () => {
  vi.stubGlobal("fetch", stub([]));

  render(<LiveMatch />);

  await screen.findByText(
    "Waiting for the demo match to start."
  );
});

test("retries a failed initial snapshot and reloads when a cursor is ahead", async () => {
  vi.useFakeTimers();
  const fetchMock = stub([match()]).mockRejectedValueOnce(new Error("offline"));
  vi.stubGlobal("fetch", fetchMock);
  render(<LiveMatch />);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(screen.getByText(/Match feed interrupted/)).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(screen.getByText("12/1")).toBeTruthy();
  await act(async () => { sockets[0].close(4009); });
  expect(sockets).toHaveLength(2);
  expect(fetchMock.mock.calls.filter(([url]) => !/\/(leaderboard|chat|commentary|intelligence)$/.test(url))).toHaveLength(5);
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

  act(() => sockets[0].receive({ type: "ready", since: 6 }));
  expect(screen.getByText("Connected")).toBeTruthy();

  await act(async () => {
    await vi.advanceTimersByTimeAsync(12000);
  });

  expect(
    screen.getByText("Waiting for new deliveries…")
  ).toBeTruthy();
});
