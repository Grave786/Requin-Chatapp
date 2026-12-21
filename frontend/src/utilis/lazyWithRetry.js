import { lazy } from "react";

const RETRY_FLAG = "rq-chunk-reload-attempted";

export default function lazyWithRetry(importFn) {
  return lazy(async () => {
    let hasRetried = false;
    try {
      hasRetried = sessionStorage.getItem(RETRY_FLAG) === "1";
    } catch {
      hasRetried = false;
    }

    try {
      const mod = await importFn();
      try {
        sessionStorage.removeItem(RETRY_FLAG);
      } catch {
        // ignore storage errors
      }
      return mod;
    } catch (error) {
      if (!hasRetried) {
        try {
          sessionStorage.setItem(RETRY_FLAG, "1");
        } catch {
          // ignore storage errors
        }
        window.location.reload();
        return new Promise(() => {});
      }
      throw error;
    }
  });
}
