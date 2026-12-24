import { useEffect, useState } from "react";

const API_BASE = (
  import.meta.env.VITE_API_URL ||
  "http://localhost:5000/api"
).replace(/\/+$/, "");

const POLL_MS = 2000;
const RECENT_LIMIT = 8;

async function getJson(path, signal) {
  const response = await fetch(API_BASE + path, {
    signal,
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error("Match API HTTP " + response.status);
  }

  return response.json();
}

export function useLiveMatch() {
  const [state, setState] = useState({
    match: null,
    balls: [],
    status: "loading",
    waiting: false
  });

  useEffect(() => {
    let active = true;
    let timer;
    let controller;

    async function refresh() {
      controller = new AbortController();

      const timeout = setTimeout(
        () => controller.abort(),
        8000
      );

      try {
        const { matches } = await getJson(
          "/matches",
          controller.signal
        );

        const match = matches.find(
          item => item.matchId === "demo"
        );

        if (!match) {
          if (active) {
            setState({
              match: null,
              balls: [],
              status: "empty",
              waiting: false
            });
          }

          return;
        }

        const since = Math.max(
          0,
          match.lastSeq - RECENT_LIMIT
        );

        const { balls } = await getJson(
          "/matches/demo/balls?since=" +
            since +
            "&limit=" +
            RECENT_LIMIT,
          controller.signal
        );

        // Keep deliveries consistent with the scoreboard.
        const recent = balls.filter(
          ball => ball.seq <= match.lastSeq
        );

        const checkedAt = performance.now();

        if (active) {
          setState(previous => {
            const progressAt =
              previous.match?.lastSeq === match.lastSeq
                ? previous.progressAt ?? checkedAt
                : checkedAt;

            return {
              match,
              balls: recent,
              status: "ready",
              progressAt,
              waiting:
                match.lastSeq === 0 ||
                checkedAt - progressAt > 10000
            };
          });
        }

      } catch {
        if (active) {
          setState(previous => ({
            ...previous,
            status: "error"
          }));
        }
      } finally {
        clearTimeout(timeout);

        if (active) {
          timer = setTimeout(refresh, POLL_MS);
        }
      }
    }

    refresh();

    return () => {
      active = false;
      clearTimeout(timer);
      controller?.abort();
    };
  }, []);

  return state;
}