import { setTimeout as sleep } from "node:timers";

/** node:timers/promises, a hundred times faster: the waits between tries are real, but short. */
function setTimeout(ms: number, value?: unknown, { signal }: { signal?: AbortSignal } = {}) {
  return new Promise((done, fail) => {
    if (signal?.aborted) return fail(signal.reason);
    const timer = sleep(() => done(value), ms / 100);
    signal?.addEventListener("abort", () => { clearTimeout(timer); fail(signal.reason); });
  });
}
export { setTimeout };
