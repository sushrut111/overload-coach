import { describe, expect, it } from "vitest";
import { CANDIDATE_MODELS, findCandidateModel } from "@/features/ai/models";
import { selectRecommendedConfig } from "@/features/ai/capabilities";
import {
  buildCoachContext,
  buildSystemPromptWithContext,
} from "@/features/ai/context";
import type { WorkoutDetail } from "@/db/repositories/workouts";
import { REPDB_EXERCISES } from "@/data/exercise-catalogue";
import { buildExerciseMap } from "@/features/exercises/catalogue";

function makeWorkout(
  id: string,
  iso: string,
  exerciseId: string,
  name: string,
  sets: { weight: number; reps: number; rir?: number | null }[]
): WorkoutDetail {
  return {
    workout: {
      id,
      routineId: null,
      name: "Push",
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
        exerciseNameSnapshot: name,
        orderIndex: 0,
        targetSets: 2,
        repRangeMin: 8,
        repRangeMax: 12,
        targetRir: 2,
        weightIncrement: 2.5,
        restSeconds: 90,
        notes: "",
        sets: sets.map((s, i) => ({
          id: `s_${id}_${i}`,
          workoutId: id,
          workoutExerciseId: `we_${id}`,
          exerciseId,
          setNumber: i + 1,
          weight: s.weight,
          reps: s.reps,
          rir: s.rir ?? null,
          durationSeconds: null,
          setType: "working",
          completed: true,
          timestamp: iso,
          notes: "",
        })),
      },
    ],
  };
}

describe("AI model registry & capability heuristics", () => {
  it("lists verified candidate models with valid default dtypes and sizes", () => {
    expect(CANDIDATE_MODELS.length).toBeGreaterThanOrEqual(3);
    for (const m of CANDIDATE_MODELS) {
      expect(m.repoId).toMatch(/^onnx-community\//);
      expect(m.dtypes.some((d) => d.dtype === m.defaultDtype)).toBe(true);
      for (const d of m.dtypes) {
        expect(d.approxDownloadMb).toBeGreaterThan(100);
      }
    }
    expect(findCandidateModel("unknown-id").id).toBe("qwen2.5-0.5b");
  });

  it("selects backend and dtype conservatively across hardware tiers", () => {
    const strongGpu = selectRecommendedConfig({
      webGpuAdapterAvailable: true,
      webGpuHasF16: true,
      webGpuMaxBufferMb: 2048,
      hasWasm: true,
      deviceMemoryGb: 8,
    });
    expect(strongGpu.recommendedBackend).toBe("webgpu");
    expect(strongGpu.recommendedDtype).toBe("q4f16");

    const noF16 = selectRecommendedConfig({
      webGpuAdapterAvailable: true,
      webGpuHasF16: false,
      webGpuMaxBufferMb: 512,
      hasWasm: true,
      deviceMemoryGb: 8,
    });
    expect(noF16.recommendedBackend).toBe("webgpu");
    expect(noF16.recommendedDtype).toBe("q8");

    const wasmOnly = selectRecommendedConfig({
      webGpuAdapterAvailable: false,
      webGpuHasF16: false,
      webGpuMaxBufferMb: null,
      hasWasm: true,
      deviceMemoryGb: 4,
    });
    expect(wasmOnly.recommendedBackend).toBe("wasm");
    expect(wasmOnly.recommendedDtype).toBe("q8");

    const none = selectRecommendedConfig({
      webGpuAdapterAvailable: false,
      webGpuHasF16: false,
      webGpuMaxBufferMb: null,
      hasWasm: false,
      deviceMemoryGb: 2,
    });
    expect(none.recommendedBackend).toBeNull();
    expect(none.recommendedModelId).toBeNull();
  });
});

describe("AI grounded workout context builder", () => {
  it("builds factual context respecting per-exercise display units and progression outputs", () => {
    const now = Date.parse("2026-12-29T12:00:00.000Z");
    const workouts = [
      makeWorkout("w1", "2026-12-20T10:00:00.000Z", "pec-deck", "Butterfly (Pec Deck)", [
        { weight: 22.68, reps: 10, rir: 2 },
        { weight: 22.68, reps: 10, rir: 2 },
      ]),
      makeWorkout("w2", "2026-12-26T10:00:00.000Z", "pec-deck", "Butterfly (Pec Deck)", [
        { weight: 22.68, reps: 12, rir: 2 },
        { weight: 22.68, reps: 12, rir: 2 },
      ]),
    ];
    const exMap = buildExerciseMap([...REPDB_EXERCISES]);
    const ctx = buildCoachContext({
      workouts,
      exerciseMap: exMap,
      exerciseUnits: { "pec-deck": "lb" },
      defaultUnit: "kg",
      defaultIncrementKg: 2.5,
      nowMs: now,
    });

    expect(ctx.summaryLast4Weeks.sessions).toBe(2);
    expect(ctx.recentWorkouts[0].exercises[0].sets).toContain("50lbx12@2RIR");
    expect(ctx.progressionRecommendations[0].action).toBe("increase");
    expect(ctx.progressionRecommendations[0].bestWeightPR).toContain("50 lb");

    const sys = buildSystemPromptWithContext(ctx, "Am I progressing on chest?");
    expect(sys).toContain("Never invent");
    expect(sys).toContain("DATA:");
    expect(sys).toContain("Butterfly (Pec Deck)");
  });
});
