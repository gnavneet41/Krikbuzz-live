import { afterEach, expect, test, vi } from "vitest";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";

import Connection from "../src/components/Connection.jsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const response = (
  status = 200,
  body = {
    status: "ok",
    database: "connected"
  }
) => new Response(JSON.stringify(body), { status });

test("renders connected API status", async () => {
  const fetchMock = vi.fn().mockResolvedValue(response());

  vi.stubGlobal("fetch", fetchMock);

  render(<Connection />);

  expect(
    screen.getByRole("status").textContent
  ).toBe("Checking API…");

  await screen.findByText(
    "API online · Database connected"
  );

  expect(fetchMock).toHaveBeenCalledWith(
    (
      import.meta.env.VITE_API_URL ||
      "http://localhost:5000/api"
    ) + "/health?details=1",
    expect.objectContaining({
      signal: expect.any(AbortSignal)
    })
  );
});

test("reports a disconnected database", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      response(503, {
        status: "degraded",
        database: "disconnected"
      })
    )
  );

  render(<Connection />);

  await screen.findByText(
    "API online · Database disconnected"
  );
});

test("shows an error and can retry", async () => {
  const fetchMock = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(response());

  vi.stubGlobal("fetch", fetchMock);

  render(<Connection />);

  await screen.findByText(
    "API unavailable. Check the server and try again."
  );

  fireEvent.click(
    screen.getByRole("button", { name: "Check again" })
  );

  await screen.findByText(
    "API online · Database connected"
  );

  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test("aborts outstanding request on unmount", async () => {
  const fetchMock = vi.fn().mockImplementation(
    () => new Promise(() => {})
  );

  vi.stubGlobal("fetch", fetchMock);

  const { unmount } = render(<Connection />);

  await waitFor(() => {
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  const signal = fetchMock.mock.calls[0][1].signal;

  unmount();

  expect(signal.aborted).toBe(true);
});