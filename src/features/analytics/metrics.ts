import type { WorkoutDetail } from "@/db/repositories/workouts";
import type { ProgressionRecommendationRecord, WeightUnit } from "@/db/schema";

export type TimeRangeKey = "4w" | "12w" | "6m" | "1y" | "all";

export const TIME_RANGE_OPTIONS: { value: TimeRangeKey; label: string }[] = [
  { value: "4w", label: "4W" },
  { value: "12w", label: "12W" },
  { value: "6m", label: "6M" },
  { value: "1y", label: "1Y" },
  { value: "all", label: "All" },
];

export function filterWorkoutsByRange(
  workouts: WorkoutDetail[],
  range: TimeRangeKey,
  nowMs: number = Date.now()
): WorkoutDetail[] {
  if (range === "all") return workouts;
  const daysMap: Record<Exclude<TimeRangeKey, "all">, number> = {
    "4w": 28,
    "12w": 84,
    "6m": 182,
    "1y": 365,
  };
  const cutoff = nowMs - daysMap[range] * 24 * 60 * 60 * 1000;
  return workouts.filter((w) => {
    const t = new Date(w.workout.completedAt ?? w.workout.startedAt).getTime();
    return t >= cutoff;
  });
}

/**
 * Epley estimated 1RM.
 * Only meaningful for rep ranges up to ~12; suppressed above 15 reps to avoid noisy estimates.
 */
export function estimateOneRepMax(weight: number, reps: number): number | null {
  if (weight <= 0 || reps <= 0 || reps > 15) return null;
  if (reps === 1) return Math.round(weight * 10) / 10;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

export interface ExerciseSessionPoint {
  workoutId: string;
  dateIso: string;
  dateLabel: string;
  unit: WeightUnit;
  maxWeight: number | null;
  totalVolume: number;
  totalReps: number;
  bestReps: number | null;
  bestE1rm: number | null;
  e1rmIsHighRepEstimate: boolean;
  avgRir: number | null;
  workingSets: number;
  setsSummary: string;
}

export interface ExercisePersonalRecords {
  heaviestWeight: { value: number; reps: number | null; dateIso: string; unit: WeightUnit } | null;
  bestE1rm: { value: number; weight: number; reps: number; dateIso: string; unit: WeightUnit } | null;
  bestSetVolume: { value: number; weight: number; reps: number; dateIso: string; unit: WeightUnit } | null;
  mostRepsAtTopWeight: { reps: number; weight: number; dateIso: string; unit: WeightUnit } | null;
}

export interface ExerciseSummaryOption {
  exerciseId: string;
  name: string;
  sessionCount: number;
  lastDateIso: string;
}

export interface WeeklyConsistencyPoint {
  weekKey: string;
  weekLabel: string;
  workouts: number;
  totalVolume: number;
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function getIsoWeekStart(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diff = (day === 0 ? -6 : 1) - day; // Monday start
  d.setDate(d.getDate() + diff);
  return d;
}

export function listTrackedExercises(workouts: WorkoutDetail[]): ExerciseSummaryOption[] {
  const map = new Map<string, ExerciseSummaryOption>();
  for (const detail of workouts) {
    const dateIso = detail.workout.completedAt ?? detail.workout.startedAt;
    for (const ex of detail.exercises) {
      const hasCompleted = ex.sets.some((s) => s.completed && s.setType !== "warmup");
      if (!hasCompleted) continue;
      const existing = map.get(ex.exerciseId);
      if (existing) {
        existing.sessionCount += 1;
        if (new Date(dateIso).getTime() > new Date(existing.lastDateIso).getTime()) {
          existing.lastDateIso = dateIso;
          existing.name = ex.exerciseNameSnapshot;
        }
      } else {
        map.set(ex.exerciseId, {
          exerciseId: ex.exerciseId,
          name: ex.exerciseNameSnapshot,
          sessionCount: 1,
          lastDateIso: dateIso,
        });
      }
    }
  }
  return [...map.values()].sort(
    (a, b) =>
      b.sessionCount - a.sessionCount ||
      new Date(b.lastDateIso).getTime() - new Date(a.lastDateIso).getTime()
  );
}

export function buildExerciseSeries(
  workouts: WorkoutDetail[],
  exerciseId: string
): ExerciseSessionPoint[] {
  const sorted = [...workouts].sort((a, b) => {
    const tA = new Date(a.workout.completedAt ?? a.workout.startedAt).getTime();
    const tB = new Date(b.workout.completedAt ?? b.workout.startedAt).getTime();
    return tA - tB;
  });

  const points: ExerciseSessionPoint[] = [];

  for (const detail of sorted) {
    const matching = detail.exercises.filter((e) => e.exerciseId === exerciseId);
    if (matching.length === 0) continue;

    const workingSets = matching
      .flatMap((e) => e.sets)
      .filter((s) => s.completed && s.setType !== "warmup");
    if (workingSets.length === 0) continue;

    let maxWeight: number | null = null;
    let totalVolume = 0;
    let totalReps = 0;
    let bestReps: number | null = null;
    let bestE1rm: number | null = null;
    let e1rmHighRep = false;
    const rirs: number[] = [];

    for (const s of workingSets) {
      if (s.weight !== null && (maxWeight === null || s.weight > maxWeight)) {
        maxWeight = s.weight;
      }
      if (s.reps !== null) {
        totalReps += s.reps;
        if (bestReps === null || s.reps > bestReps) bestReps = s.reps;
      }
      if (s.weight !== null && s.reps !== null) {
        totalVolume += s.weight * s.reps;
        const e1 = estimateOneRepMax(s.weight, s.reps);
        if (e1 !== null && (bestE1rm === null || e1 > bestE1rm)) {
          bestE1rm = e1;
          e1rmHighRep = s.reps > 10;
        }
      }
      if (s.rir !== null) rirs.push(s.rir);
    }

    const dateIso = detail.workout.completedAt ?? detail.workout.startedAt;
    const setsSummary = workingSets
      .map((s) => {
        const w = s.weight !== null ? `${s.weight}` : "BW";
        const r = s.reps !== null ? `${s.reps}` : "—";
        return `${w}×${r}`;
      })
      .join(", ");

    points.push({
      workoutId: detail.workout.id,
      dateIso,
      dateLabel: shortDate(dateIso),
      unit: detail.workout.unit,
      maxWeight,
      totalVolume: Math.round(totalVolume * 10) / 10,
      totalReps,
      bestReps,
      bestE1rm,
      e1rmIsHighRepEstimate: e1rmHighRep,
      avgRir:
        rirs.length > 0
          ? Math.round((rirs.reduce((a, b) => a + b, 0) / rirs.length) * 10) / 10
          : null,
      workingSets: workingSets.length,
      setsSummary,
    });
  }

  return points;
}

export function computeExercisePRs(
  workouts: WorkoutDetail[],
  exerciseId: string
): ExercisePersonalRecords {
  let heaviestWeight: ExercisePersonalRecords["heaviestWeight"] = null;
  let bestE1rm: ExercisePersonalRecords["bestE1rm"] = null;
  let bestSetVolume: ExercisePersonalRecords["bestSetVolume"] = null;

  const workingAll: {
    weight: number;
    reps: number;
    dateIso: string;
    unit: WeightUnit;
  }[] = [];

  for (const detail of workouts) {
    const dateIso = detail.workout.completedAt ?? detail.workout.startedAt;
    const unit = detail.workout.unit;
    for (const ex of detail.exercises) {
      if (ex.exerciseId !== exerciseId) continue;
      for (const s of ex.sets) {
        if (!s.completed || s.setType === "warmup") continue;
        if (s.weight !== null && s.weight > 0) {
          if (
            !heaviestWeight ||
            s.weight > heaviestWeight.value ||
            (s.weight === heaviestWeight.value &&
              (s.reps ?? 0) > (heaviestWeight.reps ?? 0))
          ) {
            heaviestWeight = {
              value: s.weight,
              reps: s.reps,
              dateIso,
              unit,
            };
          }
        }
        if (s.weight !== null && s.weight > 0 && s.reps !== null && s.reps > 0) {
          workingAll.push({ weight: s.weight, reps: s.reps, dateIso, unit });
          const vol = Math.round(s.weight * s.reps * 10) / 10;
          if (!bestSetVolume || vol > bestSetVolume.value) {
            bestSetVolume = { value: vol, weight: s.weight, reps: s.reps, dateIso, unit };
          }
          const e1 = estimateOneRepMax(s.weight, s.reps);
          if (e1 !== null && s.reps <= 12 && (!bestE1rm || e1 > bestE1rm.value)) {
            bestE1rm = { value: e1, weight: s.weight, reps: s.reps, dateIso, unit };
          }
        }
      }
    }
  }

  let mostRepsAtTopWeight: ExercisePersonalRecords["mostRepsAtTopWeight"] = null;
  if (heaviestWeight) {
    for (const entry of workingAll) {
      if (Math.abs(entry.weight - heaviestWeight.value) < 0.01) {
        if (!mostRepsAtTopWeight || entry.reps > mostRepsAtTopWeight.reps) {
          mostRepsAtTopWeight = { ...entry };
        }
      }
    }
  }

  return { heaviestWeight, bestE1rm, bestSetVolume, mostRepsAtTopWeight };
}

export function buildWeeklyConsistency(
  workouts: WorkoutDetail[],
  range: TimeRangeKey,
  nowMs: number = Date.now()
): WeeklyConsistencyPoint[] {
  const weeksBack = range === "4w" ? 4 : range === "12w" ? 12 : range === "6m" ? 26 : 12;
  const currentWeekStart = getIsoWeekStart(new Date(nowMs));

  const buckets = new Map<string, WeeklyConsistencyPoint>();
  if (range !== "all") {
    for (let i = weeksBack - 1; i >= 0; i--) {
      const start = new Date(currentWeekStart);
      start.setDate(start.getDate() - i * 7);
      const key = start.toISOString().slice(0, 10);
      buckets.set(key, {
        weekKey: key,
        weekLabel: start.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        workouts: 0,
        totalVolume: 0,
      });
    }
  }

  for (const detail of workouts) {
    const d = new Date(detail.workout.completedAt ?? detail.workout.startedAt);
    const start = getIsoWeekStart(d);
    const key = start.toISOString().slice(0, 10);
    const vol = detail.exercises
      .flatMap((e) => e.sets)
      .filter((s) => s.completed && s.setType !== "warmup")
      .reduce((acc, s) => acc + (s.weight ?? 0) * (s.reps ?? 0), 0);

    const existing = buckets.get(key);
    if (existing) {
      existing.workouts += 1;
      existing.totalVolume = Math.round((existing.totalVolume + vol) * 10) / 10;
    } else if (range === "all") {
      buckets.set(key, {
        weekKey: key,
        weekLabel: start.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        workouts: 1,
        totalVolume: Math.round(vol * 10) / 10,
      });
    }
  }

  return [...buckets.values()].sort((a, b) => a.weekKey.localeCompare(b.weekKey));
}

export function computeWeekStreak(
  workouts: WorkoutDetail[],
  nowMs: number = Date.now()
): number {
  if (workouts.length === 0) return 0;
  const activeWeeks = new Set<string>();
  for (const detail of workouts) {
    const start = getIsoWeekStart(
      new Date(detail.workout.completedAt ?? detail.workout.startedAt)
    );
    activeWeeks.add(start.toISOString().slice(0, 10));
  }

  let streak = 0;
  const cursor = getIsoWeekStart(new Date(nowMs));
  // Allow streak to continue if user hasn't logged yet this week but did last week
  if (!activeWeeks.has(cursor.toISOString().slice(0, 10))) {
    cursor.setDate(cursor.getDate() - 7);
  }
  while (activeWeeks.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 7);
  }
  return streak;
}

export function detectPlateausAcrossExercises(
  workouts: WorkoutDetail[]
): { exerciseId: string; name: string; sessions: number; weight: number | null; unit: WeightUnit }[] {
  const tracked = listTrackedExercises(workouts);
  const flagged: {
    exerciseId: string;
    name: string;
    sessions: number;
    weight: number | null;
    unit: WeightUnit;
  }[] = [];

  for (const ex of tracked) {
    const series = buildExerciseSeries(workouts, ex.exerciseId);
    if (series.length < 3) continue;
    const latestWeight = series[series.length - 1].maxWeight;
    if (latestWeight === null) continue;
    const streak: ExerciseSessionPoint[] = [];
    for (let i = series.length - 1; i >= 0 && streak.length < 4; i--) {
      const w = series[i].maxWeight;
      if (w !== null && Math.abs(w - latestWeight) < 0.01) {
        streak.unshift(series[i]);
      } else {
        break;
      }
    }
    if (streak.length < 3) continue;
    const firstReps = streak[0].totalReps;
    const lastReps = streak[streak.length - 1].totalReps;
    if (lastReps <= firstReps) {
      flagged.push({
        exerciseId: ex.exerciseId,
        name: ex.name,
        sessions: streak.length,
        weight: latestWeight,
        unit: streak[streak.length - 1].unit,
      });
    }
  }
  return flagged;
}

export interface RecommendationComparison {
  recommendation: ProgressionRecommendationRecord;
  actualNextWeight: number | null;
  actualNextReps: string | null;
  actualDateIso: string | null;
  metWeightTarget: boolean | null;
}

export function compareRecommendationsWithActuals(
  recommendations: ProgressionRecommendationRecord[],
  workouts: WorkoutDetail[]
): RecommendationComparison[] {
  const sortedWorkouts = [...workouts].sort((a, b) => {
    const tA = new Date(a.workout.completedAt ?? a.workout.startedAt).getTime();
    const tB = new Date(b.workout.completedAt ?? b.workout.startedAt).getTime();
    return tA - tB;
  });

  return recommendations.map((rec) => {
    const recTime = new Date(rec.createdAt).getTime();
    const nextMatch = sortedWorkouts.find((w) => {
      const wTime = new Date(w.workout.completedAt ?? w.workout.startedAt).getTime();
      if (wTime <= recTime) return false;
      return w.exercises.some(
        (e) =>
          e.exerciseId === rec.exerciseId &&
          e.sets.some((s) => s.completed && s.setType !== "warmup")
      );
    });

    if (!nextMatch) {
      return {
        recommendation: rec,
        actualNextWeight: null,
        actualNextReps: null,
        actualDateIso: null,
        metWeightTarget: null,
      };
    }

    const sets = nextMatch.exercises
      .filter((e) => e.exerciseId === rec.exerciseId)
      .flatMap((e) => e.sets)
      .filter((s) => s.completed && s.setType !== "warmup");
    const maxWeight = sets.reduce<number | null>(
      (acc, s) =>
        s.weight !== null && (acc === null || s.weight > acc) ? s.weight : acc,
      null
    );
    const repsStr = sets
      .map((s) => (s.reps !== null ? String(s.reps) : "—"))
      .join(", ");
    const targetWeight = rec.overridden
      ? rec.overrideWeight ?? rec.recommendedWeight
      : rec.recommendedWeight;
    const metWeightTarget =
      targetWeight !== null && maxWeight !== null
        ? maxWeight >= targetWeight - 0.01
        : null;

    return {
      recommendation: rec,
      actualNextWeight: maxWeight,
      actualNextReps: repsStr,
      actualDateIso: nextMatch.workout.completedAt ?? nextMatch.workout.startedAt,
      metWeightTarget,
    };
  });
}
