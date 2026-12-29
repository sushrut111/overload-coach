import { describe, expect, it } from "vitest";
import { computeSetVolume, computeWorkoutStats, formatSetSummary } from "@/features/workouts/utils";
import type { WorkoutSetRecord } from "@/db/schema";

const baseSet: WorkoutSetRecord = {
  id: "s1",
  workoutId: "w1",
  workoutExerciseId: "we1",
  exerciseId: "bench-press",
  setNumber: 1,
  weight: 60,
  reps: 10,
  rir: 2,
  durationSeconds: null,
  setType: "working",
  completed: true,
  timestamp: "2026-12-29T10:00:00.000Z",
  notes: "",
};

describe("workout utils", () => {
  it("computes working set volume and ignores warmups/incomplete sets", () => {
    expect(computeSetVolume(baseSet)).toBe(600);
    expect(computeSetVolume({ ...baseSet, setType: "warmup" })).toBe(0);
    expect(computeSetVolume({ ...baseSet, completed: false })).toBe(0);
    expect(computeSetVolume({ ...baseSet, weight: null })).toBe(0);
  });

  it("computes workout stats across exercises", () => {
    const stats = computeWorkoutStats({
      workout: {
        id: "w1",
        routineId: null,
        name: "Push",
        status: "completed",
        startedAt: "2026-12-29T10:00:00.000Z",
        completedAt: "2026-12-29T10:45:00.000Z",
        durationSeconds: 2700,
        unit: "kg",
        notes: "",
      },
      exercises: [
        {
          id: "we1",
          workoutId: "w1",
          exerciseId: "bench-press",
          exerciseNameSnapshot: "Bench Press",
          orderIndex: 0,
          targetSets: 3,
          repRangeMin: 8,
          repRangeMax: 12,
          targetRir: 2,
          weightIncrement: 2.5,
          restSeconds: 120,
          notes: "",
          sets: [
            { ...baseSet, id: "s0", setType: "warmup", weight: 40, reps: 10 },
            { ...baseSet, id: "s1", weight: 60, reps: 10 },
            { ...baseSet, id: "s2", weight: 60, reps: 9 },
            { ...baseSet, id: "s3", weight: 60, reps: 8, completed: false },
          ],
        },
      ],
    });

    expect(stats.completedSets).toBe(3);
    expect(stats.workingSets).toBe(2);
    expect(stats.totalVolume).toBe(1140);
    expect(stats.exerciseCount).toBe(1);
  });

  it("formats set summary cleanly", () => {
    expect(formatSetSummary(baseSet, "kg")).toBe("60 kg × 10 @2RIR");
    expect(formatSetSummary({ ...baseSet, weight: null, rir: null }, "kg")).toBe("BW × 10");
  });
});
