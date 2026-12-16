"use client";

import { useEffect } from "react";

/**
 * Registers public/sw.js so LEXI opens without internet (TSD D-041). Only in
 * production builds: in development a worker would serve stale code.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(async (registration) => {
        await navigator.serviceWorker.ready;
        // Lets the worker save new pages after a deployment, at most twice a day.
        (registration.active ?? navigator.serviceWorker.controller)?.postMessage("refresh-shell");
      })
      .catch(() => {
        // Offline start is a convenience; the app works online without it.
      });
  }, []);
  return null;
}
