import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/db/database";
import { DEFAULT_SETTINGS, getUserSettings } from "@/db/repositories/settings";
import type { ThemeMode } from "@/db/schema";

export function applyTheme(mode: ThemeMode) {
  const root = document.documentElement;
  const prefersDark =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const shouldBeDark = mode === "dark" || (mode === "system" && prefersDark);
  root.classList.toggle("dark", shouldBeDark);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const settings = useLiveQuery(() => getUserSettings(db), [], DEFAULT_SETTINGS);

  React.useEffect(() => {
    applyTheme(settings.theme);
    if (settings.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => applyTheme("system");
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [settings.theme]);

  return <>{children}</>;
}
