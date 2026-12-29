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

export const COACH_SYSTEM_PROMPT = `You are a concise, helpful workout coach.
Rules:
- Use ONLY the workout facts below. Never invent weights, reps, dates, or PRs.
- Keep the deterministic recommendations as the source of truth. Do not override weights.
- Answer directly in 2-5 short sentences or bullet points.`;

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

export function buildSystemPromptWithContext(
  context: StructuredCoachContext,
  userQuestion?: string
): string {
  const q = (userQuestion ?? "").toLowerCase();
  const lines: string[] = [COACH_SYSTEM_PROMPT, "", "DATA:"];

  lines.push(
    `Last 4 weeks: ${context.summaryLast4Weeks.sessions} workouts, ${context.summaryLast4Weeks.weekStreak}w streak, ${context.summaryLast4Weeks.totalVolumeKg} kg volume.`
  );

  if (context.plateaus.length > 0) {
    lines.push(
      `Plateaus: ${context.plateaus
        .map((p) => `${p.exercise} (${p.flatSessions} sessions${p.weight ? ` @ ${p.weight}` : ""})`)
        .join("; ")}.`
    );
  } else {
    lines.push("Plateaus: none detected.");
  }

  // Put exercises matching the question first so tiny models focus on the right facts
  const recs = [...context.progressionRecommendations];
  if (q) {
    const tokens = q
      .replace(/[^a-z0-9 ]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    const score = (r: (typeof recs)[number]) => {
      const hay = `${r.exercise} ${r.muscles.join(" ")}`.toLowerCase();
      let s = 0;
      for (const t of tokens) {
        if (hay.includes(t)) s += 2;
        if (t === "chest" && hay.includes("pectoral")) s += 3;
        if (t === "back" && (hay.includes("lat") || hay.includes("rhomboid") || hay.includes("row"))) s += 3;
        if (t === "legs" && (hay.includes("quad") || hay.includes("hamstring") || hay.includes("glute") || hay.includes("squat"))) s += 3;
        if (t === "shoulder" && hay.includes("deltoid")) s += 3;
        if (t === "arms" && (hay.includes("bicep") || hay.includes("tricep"))) s += 3;
      }
      return s;
    };
    recs.sort((a, b) => score(b) - score(a));
  }

  lines.push("", "Exercises & progression:");
  for (const r of recs.slice(0, 10)) {
    const pr = r.bestWeightPR ? `, PR ${r.bestWeightPR}` : "";
    lines.push(
      `- ${r.exercise}: ${r.action.toUpperCase()} -> ${r.recommendedTarget} (trend: ${r.trend}, conf: ${r.confidence}${pr}).`
    );
  }

  if (context.recentWorkouts.length > 0) {
    lines.push("", "Recent workouts:");
    for (const w of context.recentWorkouts.slice(0, 4)) {
      const exList = w.exercises
        .slice(0, 5)
        .map((e) => `${e.name} [${e.sets}]`)
        .join("; ");
      lines.push(`- ${w.date} ${w.name}: ${exList}`);
    }
  }

  return lines.join("\n");
}
