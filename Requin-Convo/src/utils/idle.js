export function runAfterTransition(fn, delayMs = 250) {
  let cancelled = false;
  let timerId = null;
  let idleId = null;

  const invoke = () => {
    if (cancelled || typeof fn !== "function") return;
    try {
      const result = fn();
      if (result && typeof result.then === "function") {
        result.catch(() => {
          if (typeof __DEV__ !== "undefined" && __DEV__) {
            console.warn("[idle] Deferred task failed");
          }
        });
      }
    } catch {
      if (typeof __DEV__ !== "undefined" && __DEV__) {
        console.warn("[idle] Deferred task failed");
      }
    }
  };

  timerId = setTimeout(() => {
    timerId = null;
    if (cancelled) return;
    if (typeof requestIdleCallback === "function") {
      idleId = requestIdleCallback(() => {
        idleId = null;
        invoke();
      });
    } else {
      invoke();
    }
  }, delayMs);

  return function cancel() {
    cancelled = true;
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    if (idleId !== null && typeof cancelIdleCallback === "function") {
      cancelIdleCallback(idleId);
      idleId = null;
    }
  };
}
