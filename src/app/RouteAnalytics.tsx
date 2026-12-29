import * as React from "react";
import { useLocation } from "react-router-dom";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

const ALLOWED_PATHS = new Set([
  "/",
  "/exercises",
  "/routines",
  "/workout",
  "/history",
  "/analytics",
  "/coach",
  "/settings",
]);

/**
 * Sends aggregate page-view events for known app routes only.
 * Never sends workout data, exercise names, weights, reps, notes, or user IDs.
 */
export function RouteAnalytics() {
  const { pathname } = useLocation();

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.gtag !== "function") return;
    if (!ALLOWED_PATHS.has(pathname)) return;
    try {
      window.gtag("event", "page_view", {
        page_path: `/overload-coach/#${pathname}`,
        page_location: `${window.location.origin}/overload-coach/#${pathname}`,
        page_title: document.title,
      });
    } catch {
      // Fail silently offline or if blocked
    }
  }, [pathname]);

  return null;
}
