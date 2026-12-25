// Periodic reconciliation repairs missed queue submissions without replaying business mutations.
// This is eventual cache repair, not a transactional outbox.
export function startSEORecovery({ reconcile, onError = console.error, intervalMs = 60000 }) {
  let running = false, stopped = false;
  const tick = async () => {
    if (running || stopped) return false;
    running = true;
    try { await reconcile(); return true; }
    catch (error) { onError(error); return false; }
    finally { running = false; }
  };
  const timer = setInterval(() => { void tick(); }, intervalMs);
  timer.unref?.();
  void tick();
  return { tick, stop() { stopped = true; clearInterval(timer); } };
}
