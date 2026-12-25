import { afterEach, expect, test, vi } from "vitest";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import PredictionControls from "../src/components/PredictionControls.jsx";
import Leaderboard from "../src/components/Leaderboard.jsx";

const match = { matchId: "demo", innings: 1, legalBalls: 0, overStarted: true, oversPerInnings: 3 };
const json = data => new Response(JSON.stringify(data));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("fan signs in and predicts a future over after a wide has locked the current one", async () => {
  function Controls(props) {
    const [session, setSession] = useState(null);
    return <PredictionControls {...props} session={session} setSession={setSession} />;
  }
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(json({ token: "test-token", user: { name: "Ada", role: "fan" } }))
    .mockResolvedValueOnce(json({ prediction: { status: "pending" } }));
  vi.stubGlobal("fetch", fetchMock);
  const view = render(<Controls match={match} connection="Connected" />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "fan@example.test" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-pass" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  const over = await screen.findByLabelText(/Innings 1/);
  expect(over.value).toBe("2");
  fireEvent.change(over, { target: { value: "3" } });
  fireEvent.change(screen.getByLabelText("Runs"), { target: { value: "11+" } });
  fireEvent.click(screen.getByRole("button", { name: "Submit prediction" }));
  expect((await screen.findByRole("button", { name: "Prediction submitted" })).disabled).toBe(true);
  const [url, options] = fetchMock.mock.calls[1];
  expect(url).toMatch(/\/matches\/demo\/predictions$/);
  expect(options.headers.Authorization).toBe("Bearer test-token");
  expect(JSON.parse(options.body)).toEqual({ innings: 1, over: 3, bucket: "11+" });
  view.rerender(<Controls match={{ ...match, inningsComplete: true }} connection="Reconnecting" />);
  expect(screen.getByLabelText(/Innings 2/).value).toBe("1");
  expect(screen.getByRole("button", { name: "Submit prediction" }).disabled).toBe(true);
});

test("a socket standings update survives a slower older snapshot, and reconnection refreshes it", async () => {
  const standings = (seq, points) => ({ matchId: "demo", seq, entries: [{ rank: 1, name: "Ada", settled: 1, points }] });
  let finish;
  const fetchMock = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(json(standings(24,20)));
  vi.stubGlobal("fetch", fetchMock);
  const view = render(<Leaderboard matchId="demo" board={null} readyCount={0} />);
  view.rerender(<Leaderboard matchId="demo" board={standings(12,10)} readyCount={0} />);
  expect(screen.getByRole("cell", { name: "10" })).toBeTruthy();
  await act(async () => finish(json(standings(6,3))));
  expect(screen.getByRole("cell", { name: "10" })).toBeTruthy();
  view.rerender(<Leaderboard matchId="demo" board={standings(12,10)} readyCount={1} />);
  expect(await screen.findByRole("cell", { name: "20" })).toBeTruthy();
});
