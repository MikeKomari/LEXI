"use client";

import { useEffect, useState } from "react";
import { LOCAL_PROFILE, greetingFor } from "@/lib/profile";

/*
 * The greeting depends on the reader's local clock, so it is resolved in an
 * effect after mount. That keeps the dashboard statically prerenderable and
 * avoids a hydration mismatch between the prerendered HTML and the browser.
 */
export function DashboardGreeting() {
  const [greeting, setGreeting] = useState<string | null>(null);

  useEffect(() => {
    setGreeting(greetingFor(new Date()));
  }, []);

  return (
    <h1 className="page-title">
      {greeting === null ? LOCAL_PROFILE.displayName : `${greeting}, ${LOCAL_PROFILE.displayName}`}
    </h1>
  );
}
