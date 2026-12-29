import { describe, expect, it } from "vitest";
import {
  buildExerciseSeries,
  buildWeeklyConsistency,
  compareRecommendationsWithActuals,
  computeExercisePRs,
  computeWeekStreak,
  detectPlateausAcrossExercises,
  estimateOneRepMax,
  filterWorkoutsByRange,
} from "@/features/analytics/metrics";
import type { WorkoutDetail } from "@/db/repositories/workouts";
import type { ProgressionRecommendationRecord } from "@/db/schema";

function makeWorkout(
  id: string,
  iso: string,
  exerciseId: string,
  sets: { weight: number; reps: number; rir?: number; warmup?: boolean }[]
): WorkoutDetail {
  return {
    workout: {
      id,
      routineId: null,
      name: "Test",
      status: "completed",
      startedAt: iso,
      completedAt: iso,
      durationSeconds: 2400,
      unit: "kg",
      notes: "",
    },
    exercises: [
      {
        id: `we_${id}`,
        workoutId: id,
        exerciseId,
        exerciseNameSnapshot: "Bench Press",
        orderIndex: 0,
        targetSets: 3,
        repRangeMin: 8,
        repRangeMax: 12,
        targetRir: 2,
        weightIncrement: 2.5,
        restSeconds: 120,
        notes: "",
        sets: sets.map((s, idx) => ({
          id: `s_${id}_${idx}`,
          workoutId: id,
          workoutExerciseId: `we_${id}`,
          exerciseId,
          setNumber: idx + 1,
          weight: s.weight,
          reps: s.reps,
          rir: s.rir ?? 2,
          durationSeconds: null,
          setType: s.warmup ? "warmup" : "working",
          completed: true,
          timestamp: iso,
          notes: "",
        })),
      },
    ],
  };
}

describe("analytics metrics", () => {
  it("estimates 1RM via Epley and suppresses high-rep noise (>15 reps)", () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(100, 10)).toBeCloseTo(133.3, 1);
    expect(estimateOneRepMax(60, 20)).toBeNull();
    expect(estimateOneRepMax(0, 10)).toBeNull();
  });

  it("computes exercise series, volume (excluding warmups), and PRs", () => {
    const workouts = [
      makeWorkout("w1", "2026-12-01T10:00:00.000Z", "bench-press", [
        { weight: 40, reps: 10, warmup: true },
        { weight: 60, reps: 10 },
        { weight: 60, reps: 9 },
      ]),
      makeWorkout("w2", "2026-12-08T10:00:00.000Z", "bench-press", [
        { weight: 65, reps: 8 },
        { weight: 65, reps: 8 },
      ]),
    ];

    const series = buildExerciseSeries(workouts, "bench-press");
    expect(series).toHaveLength(2);
    expect(series[0].totalVolume).toBe(1140);
    expect(series[1].maxWeight).toBe(65);

    const prs = computeExercisePRs(workouts, "bench-press");
    expect(prs.heaviestWeight?.value).toBe(65);
    expect(prs.bestSetVolume?.value).toBe(600);
    expect(prs.bestE1rm?.weight).toBe(65);
    expect(prs.mostRepsAtTopWeight?.reps).toBe(8);
  });

  it("filters by time range, computes weekly consistency, streak, and plateaus", () => {
    const now = Date.parse("2026-12-29T12:00:00.000Z");
    const workouts = [
      makeWorkout("old", "2026-08-01T10:00:00.000Z", "bench-press", [
        { weight: 50, reps: 10 },
      ]),
      makeWorkout("w1", "2026-12-10T10:00:00.000Z", "bench-press", [
        { weight: 60, reps: 9 },
      ]),
      makeWorkout("w2", "2026-12-17T10:00:00.000Z", "bench-press", [
        { weight: 60, reps: 9 },
      ]),
      makeWorkout("w3", "2026-12-24T10:00:00.000Z", "bench-press", [
        { weight: 60, reps: 8 },
      ]),
    ];

    expect(filterWorkoutsByRange(workouts, "4w", now)).toHaveLength(3);
    expect(computeWeekStreak(workouts, now)).toBe(3);

    const weekly = buildWeeklyConsistency(
      filterWorkoutsByRange(workouts, "4w", now),
      "4w",
      now
    );
    expect(weekly).toHaveLength(4);

    const plateaus = detectPlateausAcrossExercises(workouts);
    expect(plateaus).toHaveLength(1);
    expect(plateaus[0].exerciseId).toBe("bench-press");
  });

  it("compares saved recommendations (and overrides) against actual next session", () => {
    const workouts = [
      makeWorkout("w_next", "2026-12-28T10:00:00.000Z", "bench-press", [
        { weight: 62.5, reps: 9 },
        { weight: 62.5, reps: 8 },
      ]),
    ];
    const rec: ProgressionRecommendationRecord = {
      id: "rec_1",
      exerciseId: "bench-press",
      workoutId: "w_prev",
      createdAt: "2026-12-25T10:00:00.000Z",
      action: "increase",
      recommendedWeight: 65,
      recommendedRepMin: 8,
      recommendedRepMax: 12,
      confidence: "high",
      reasoning: "test",
      inputsJson: "{}",
      overridden: true,
      overrideWeight: 62.5,
      overrideNote: "conservative bump",
    };

    const compared = compareRecommendationsWithActuals([rec], workouts);
    expect(compared[0].actualNextWeight).toBe(62.5);
    expect(compared[0].metWeightTarget).toBe(true);
  });
});
