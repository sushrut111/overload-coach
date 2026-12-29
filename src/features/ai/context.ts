import type { WorkoutDetail } from "@/db/repositories/workouts";
import type { Exercise, WeightUnit } from "@/db/schema";
import {
  computeExercisePRs,
  computeWeekStreak,
  detectPlateausAcrossExercises,
  filterWorkoutsByRange,
  listTrackedExercises,
} from "@/features/analytics/metrics";
import { evaluateProgression } from "@/features/progression";
import { formatNumber, resolveExerciseUnit, toDisplayWeight } from "@/lib/utils";

export const QUICK_PROMPTS = [
  "Why did the app recommend increasing or maintaining weight?",
  "Am I progressing on my chest exercises?",
  "Which exercises have plateaued?",
  "Summarise my last four weeks.",
  "What should I focus on in my next workout?",
] as const;

export const COACH_SYSTEM_PROMPT = `You are Overload Coach's local workout explanation assistant.
Rules you must follow strictly:
1. Only cite facts that appear in the WORKOUT_DATA JSON provided below.
2. NEVER invent workouts, exercises, weights, reps, dates, RIR, or personal records.
3. The deterministic progression engine outputs in WORKOUT_DATA are the source of truth. Explain them clearly — do NOT override weights or prescribe arbitrary loads.
4. If the user asks about something not present in WORKOUT_DATA, say clearly that it is not recorded in their local history.
5. Keep responses concise, practical, and easy to read on a phone.`;

export interface StructuredCoachContext {
  generatedAt: string;
  summaryLast4Weeks: {
    sessions: number;
    weekStreak: number;
    totalVolumeKg: number;
  };
  plateaus: {
    exercise: string;
    flatSessions: number;
    weight: string | null;
  }[];
  recentWorkouts: {
    date: string;
    name: string;
    durationMin: number | null;
    exercises: {
      name: string;
      sets: string;
    }[];
  }[];
  progressionRecommendations: {
    exercise: string;
    muscles: string[];
    action: string;
    strategy: string;
    recommendedTarget: string;
    confidence: string;
    trend: string;
    reasoning: string;
    bestWeightPR: string | null;
  }[];
}

export function buildCoachContext(input: {
  workouts: WorkoutDetail[];
  exerciseMap: Map<string, Exercise>;
  exerciseUnits?: Record<string, WeightUnit>;
  defaultUnit: WeightUnit;
  defaultIncrementKg: number;
  nowMs?: number;
}): StructuredCoachContext {
  const {
    workouts,
    exerciseMap,
    exerciseUnits,
    defaultUnit,
    defaultIncrementKg,
    nowMs = Date.now(),
  } = input;

  const last4Weeks = filterWorkoutsByRange(workouts, "4w", nowMs);
  const totalVolumeKg = Math.round(
    last4Weeks
      .flatMap((w) => w.exercises)
      .flatMap((e) => e.sets)
      .filter((s) => s.completed && s.setType !== "warmup")
      .reduce((acc, s) => acc + (s.weight ?? 0) * (s.reps ?? 0), 0)
  );

  const tracked = listTrackedExercises(workouts).slice(0, 14);
  const plateausRaw = detectPlateausAcrossExercises(workouts);

  const plateaus = plateausRaw.map((p) => {
    const u = resolveExerciseUnit(p.exerciseId, exerciseUnits, p.unit);
    const shownW = toDisplayWeight(p.weight, u, p.unit);
    return {
      exercise: p.name,
      flatSessions: p.sessions,
      weight: shownW !== null ? `${shownW} ${u}` : null,
    };
  });

  const sortedRecent = [...workouts]
    .sort(
      (a, b) =>
        new Date(b.workout.completedAt ?? b.workout.startedAt).getTime() -
        new Date(a.workout.completedAt ?? a.workout.startedAt).getTime()
    )
    .slice(0, 6);

  const recentWorkouts = sortedRecent.map((w) => ({
    date: (w.workout.completedAt ?? w.workout.startedAt).slice(0, 10),
    name: w.workout.name,
    durationMin:
      w.workout.durationSeconds !== null
        ? Math.round(w.workout.durationSeconds / 60)
        : null,
    exercises: w.exercises.slice(0, 8).map((e) => {
      const u = resolveExerciseUnit(e.exerciseId, exerciseUnits, w.workout.unit);
      const setsText = e.sets
        .filter((s) => s.completed)
        .map((s) => {
          if (s.durationSeconds !== null && s.reps === null) {
            return `${s.durationSeconds}s`;
          }
          const shownW = toDisplayWeight(s.weight, u, w.workout.unit);
          const wPart = shownW !== null ? `${shownW}${u}` : "BW";
          const rPart = s.reps !== null ? `${s.reps}` : "—";
          const rirPart = s.rir !== null ? `@${s.rir}RIR` : "";
          return `${wPart}x${rPart}${rirPart}`;
        })
        .join(", ");
      return {
        name: e.exerciseNameSnapshot,
        sets: setsText || "no completed sets",
      };
    }),
  }));

  const progressionRecommendations = tracked.map((item) => {
    const meta = exerciseMap.get(item.exerciseId);
    const u = resolveExerciseUnit(item.exerciseId, exerciseUnits, defaultUnit);
    const sessions = workouts
      .filter((w) => w.exercises.some((e) => e.exerciseId === item.exerciseId))
      .map((w) => ({
        workoutId: w.workout.id,
        completedAt: w.workout.completedAt ?? w.workout.startedAt,
        unit: w.workout.unit,
        sets: w.exercises
          .filter((e) => e.exerciseId === item.exerciseId)
          .flatMap((e) => e.sets)
          .map((s) => ({
            weight: s.weight,
            reps: s.reps,
            rir: s.rir,
            durationSeconds: s.durationSeconds,
            setType: s.setType,
            completed: s.completed,
          })),
      }));

    const latestCfg = workouts
      .flatMap((w) => w.exercises)
      .find((e) => e.exerciseId === item.exerciseId);

    const res = evaluateProgression({
      config: {
        exerciseId: item.exerciseId,
        name: meta?.name ?? item.name,
        category: meta?.category ?? "strength",
        forceType: meta?.forceType ?? "push",
        equipment: meta?.equipment ?? null,
        isUnilateral: meta?.isUnilateral ?? false,
        isBodyweight: meta?.isBodyweight ?? false,
        unit: "kg",
        targetSets: latestCfg?.targetSets ?? 3,
        repRangeMin: latestCfg?.repRangeMin ?? 8,
        repRangeMax: latestCfg?.repRangeMax ?? 12,
        targetRir: latestCfg?.targetRir ?? 2,
        weightIncrement: latestCfg?.weightIncrement ?? defaultIncrementKg,
      },
      sessions,
    });

    const shownTargetW = toDisplayWeight(res.recommendedWeight, u, res.unit);
    const prs = computeExercisePRs(workouts, item.exerciseId);
    const shownPrW = prs.heaviestWeight
      ? toDisplayWeight(prs.heaviestWeight.value, u, prs.heaviestWeight.unit)
      : null;

    let targetStr = "hold / baseline";
    if (res.recommendedDurationSeconds !== null) {
      targetStr = `${res.recommendedDurationSeconds}s`;
    } else if (shownTargetW !== null && res.recommendedRepMin !== null && res.recommendedRepMax !== null) {
      targetStr = `${shownTargetW} ${u}, ${res.recommendedRepMin}-${res.recommendedRepMax} reps`;
    } else if (res.recommendedRepMin !== null && res.recommendedRepMax !== null) {
      targetStr = `${res.recommendedRepMin}-${res.recommendedRepMax} reps`;
    }

    return {
      exercise: item.name,
      muscles: meta?.primaryMuscles ?? [],
      action: res.action,
      strategy: res.strategy,
      recommendedTarget: targetStr,
      confidence: res.confidence,
      trend: res.trend,
      reasoning: res.reasoning,
      bestWeightPR:
        shownPrW !== null && prs.heaviestWeight
          ? `${formatNumber(shownPrW)} ${u} (${prs.heaviestWeight.dateIso.slice(0, 10)})`
          : null,
    };
  });

  return {
    generatedAt: new Date(nowMs).toISOString().slice(0, 10),
    summaryLast4Weeks: {
      sessions: last4Weeks.length,
      weekStreak: computeWeekStreak(workouts, nowMs),
      totalVolumeKg,
    },
    plateaus,
    recentWorkouts,
    progressionRecommendations,
  };
}

export function buildSystemPromptWithContext(context: StructuredCoachContext): string {
  return `${COACH_SYSTEM_PROMPT}\n\nWORKOUT_DATA:\n${JSON.stringify(context)}`;
}
