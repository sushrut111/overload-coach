import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OverloadCoachDB } from "@/db/database";
import {
  listRecommendationsForExercise,
  overrideRecommendation,
  saveProgressionRecommendation,
} from "@/db/repositories/recommendations";
import { evaluateProgression, type ProgressionInput } from "@/features/progression";

let testDb: OverloadCoachDB;

beforeEach(() => {
  testDb = new OverloadCoachDB(`RecTest_${Math.random().toString(36).slice(2)}`);
});

afterEach(async () => {
  await testDb.delete();
});

describe("progression recommendations repository", () => {
  it("persists recommendation inputs/outputs and records manual overrides", async () => {
    const input: ProgressionInput = {
      config: {
        exerciseId: "bench-press",
        name: "Barbell Bench Press",
        category: "strength",
        forceType: "push",
        equipment: "barbell",
        isUnilateral: false,
        isBodyweight: false,
        unit: "kg",
        targetSets: 3,
        repRangeMin: 8,
        repRangeMax: 12,
        targetRir: 2,
        weightIncrement: 2.5,
      },
      sessions: [
        {
          workoutId: "w1",
          completedAt: "2026-12-20T10:00:00.000Z",
          unit: "kg",
          sets: [
            { weight: 60, reps: 11, rir: 2, durationSeconds: null, setType: "working", completed: true },
            { weight: 60, reps: 11, rir: 2, durationSeconds: null, setType: "working", completed: true },
            { weight: 60, reps: 11, rir: 2, durationSeconds: null, setType: "working", completed: true },
          ],
        },
        {
          workoutId: "w2",
          completedAt: "2026-12-24T10:00:00.000Z",
          unit: "kg",
          sets: [
            { weight: 60, reps: 12, rir: 2, durationSeconds: null, setType: "working", completed: true },
            { weight: 60, reps: 12, rir: 2, durationSeconds: null, setType: "working", completed: true },
            { weight: 60, reps: 12, rir: 2, durationSeconds: null, setType: "working", completed: true },
          ],
        },
      ],
    };

    const result = evaluateProgression(input);
    expect(result.action).toBe("increase");
    expect(result.recommendedWeight).toBe(62.5);

    const saved = await saveProgressionRecommendation(
      input,
      result,
      { workoutId: "w2" },
      testDb
    );
    expect(JSON.parse(saved.inputsJson).sessions).toHaveLength(2);
    expect(saved.overridden).toBe(false);

    const overridden = await overrideRecommendation(
      saved.id,
      { overrideWeight: 60, overrideNote: "Left shoulder felt stiff" },
      testDb
    );
    expect(overridden.overridden).toBe(true);
    expect(overridden.overrideWeight).toBe(60);
    expect(overridden.overrideNote).toBe("Left shoulder felt stiff");

    const rows = await listRecommendationsForExercise("bench-press", testDb);
    expect(rows).toHaveLength(1);
    expect(rows[0].recommendedWeight).toBe(62.5); // original recommendation preserved!
    expect(rows[0].overrideWeight).toBe(60);
  });
});
