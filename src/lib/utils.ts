import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function createId(prefix = ""): string {
  const raw =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return prefix ? `${prefix}_${raw}` : raw;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${mins}m`;
  }
  if (mins > 0) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  return `${secs}s`;
}

export function formatTimerClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
}

export function formatRelativeDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays > 1 && diffDays < 7) return `${diffDays}d ago`;
  return formatDate(iso);
}

export function kgToLb(kg: number): number {
  return Math.round(kg * 2.20462262 * 10) / 10;
}

export function lbToKg(lb: number): number {
  return Math.round((lb / 2.20462262) * 100) / 100;
}

export function toDisplayWeight(
  kg: number | null | undefined,
  displayUnit: "kg" | "lb",
  storedUnit: "kg" | "lb" = "kg"
): number | null {
  if (kg === null || kg === undefined || !Number.isFinite(kg)) return null;
  if (displayUnit === storedUnit) return Math.round(kg * 100) / 100;
  return storedUnit === "kg" ? kgToLb(kg) : lbToKg(kg);
}

export function fromDisplayWeight(
  value: number | null | undefined,
  displayUnit: "kg" | "lb",
  storedUnit: "kg" | "lb" = "kg"
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  if (displayUnit === storedUnit) return Math.round(value * 100) / 100;
  return displayUnit === "lb" ? lbToKg(value) : kgToLb(value);
}

export function resolveExerciseUnit(
  exerciseId: string,
  exerciseUnits: Record<string, "kg" | "lb"> | undefined,
  fallbackUnit: "kg" | "lb"
): "kg" | "lb" {
  return exerciseUnits?.[exerciseId] ?? fallbackUnit;
}

export function formatNumber(value: number, maxDecimals = 1): string {
  return Number.isInteger(value)
    ? value.toString()
    : value.toFixed(maxDecimals).replace(/\.?0+$/, "");
}
