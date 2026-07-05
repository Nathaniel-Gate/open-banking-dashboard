/**
 * Rate-limited sync scheduler.
 *
 * Bank balances don't change minute-to-minute, and polling open-banking
 * APIs too often is how you earn a 429. The scheduler enforces two limits:
 *
 *   - a background interval (default 15 minutes) between automatic syncs
 *   - a minimum gap between ANY two syncs, so mashing the "Sync now"
 *     button can't stampede the API either
 */

function createScheduler({ run, intervalMs = 15 * 60 * 1000, minGapMs = 60 * 1000 }) {
  let timer = null;
  let lastStartedAt = 0;
  let lastResult = null;
  let running = false;

  async function execute() {
    if (running) return { skipped: true, reason: 'already-running' };
    running = true;
    lastStartedAt = Date.now();
    try {
      lastResult = { ok: true, at: new Date().toISOString(), detail: await run() };
    } catch (err) {
      lastResult = { ok: false, at: new Date().toISOString(), error: err.message };
    } finally {
      running = false;
    }
    return lastResult;
  }

  return {
    /** Kick off the first sync immediately, then repeat on the interval. */
    start() {
      execute();
      timer = setInterval(execute, intervalMs);
      if (timer.unref) timer.unref(); // don't hold the process open
    },

    /**
     * Manually request a sync (e.g. from POST /api/sync). Throttled: if a
     * sync ran more recently than minGapMs ago, this is refused with a
     * retry hint rather than hitting the API again.
     */
    async trigger() {
      const elapsed = Date.now() - lastStartedAt;
      if (lastStartedAt && elapsed < minGapMs) {
        return { skipped: true, reason: 'rate-limited', retryInMs: minGapMs - elapsed };
      }
      return execute();
    },

    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },

    get lastResult() {
      return lastResult;
    },
  };
}

module.exports = { createScheduler };
