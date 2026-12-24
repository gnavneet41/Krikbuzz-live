import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { appendBall, ensureDemoMatch, releaseLease, DEMO_MATCH_ID } from "../services/matchService.js";

export function createSimulator({ intervalMs = 2500, oversPerInnings = 20, enabled = true,
  generate, onError = error => console.error("Simulator delivery failed:", error.name) } = {}) {
  const owner = randomUUID();
  let running = false, timer, inFlight, starting, stopping;

  function schedule(delay) {
    timer = setTimeout(() => {
      inFlight = tick();
    }, delay);
  }

  async function tick() {
    const startedAt = performance.now();
    try {
      await appendBall(DEMO_MATCH_ID, { owner, generate });
    } catch (error) {
      onError(error);
    } finally {
      if (running) schedule(Math.max(0, intervalMs - (performance.now() - startedAt)));
    }
  }

  function start() {
    if (stopping) return stopping.then(start);
    if (starting) return starting;
    if (running) return Promise.resolve();
    starting = (async () => {
      await ensureDemoMatch(oversPerInnings);
      if (enabled) {
        running = true;
        schedule(0);
      }
    })().finally(() => { starting = undefined; });
    return starting;
  }

  function stop() {
    if (stopping) return stopping;
    stopping = (async () => {
      await starting;
      running = false;
      clearTimeout(timer);
      await inFlight;
      await releaseLease(DEMO_MATCH_ID, owner);
    })().finally(() => { stopping = undefined; });
    return stopping;
  }

  return { start, stop, isRunning: () => running };
}
