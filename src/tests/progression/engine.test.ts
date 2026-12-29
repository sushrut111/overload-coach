import { describe, expect, it } from "vitest";
import {
  evaluateProgression,
  resolveProgressionStrategy,
  type ExerciseConfig,
  type HistoricalSessionInput,
} from "@/features/progression";

const baseBarbell: ExerciseConfig = {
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
};

function makeSession(
  idx: number,
  weight: number | null,
  repsList: (number | null)[],
  options?: { rir?: number | null; unit?: "kg" | "lb"; duration?: number | null }
): HistoricalSessionInput {
  const date = new Date(Date.UTC(2026, 10, 1 + idx * 3)).toISOString();
  return {
    workoutId: `w_${idx}`,
    completedAt: date,
    unit: options?.unit ?? "kg",
    sets: repsList.map((reps) => ({
      weight,
      reps,
      rir: options?.rir === undefined ? 2 : options.rir,
      durationSeconds: options?.duration ?? null,
      setType: "working",
      completed: true,
    })),
  };
}

describe("deterministic progression engine", () => {
  it("is strictly reproducible for identical inputs (independent of input order)", () => {
    const s1 = makeSession(1, 30, [10, 9, 8]);
    const s2 = makeSession(2, 30, [11, 10, 9]);
    const s3 = makeSession(3, 30, [12, 12, 12]);

    const rA = evaluateProgression({ config: baseBarbell, sessions: [s1, s2, s3] });
    const rB = evaluateProgression({ config: baseBarbell, sessions: [s3, s1, s2] });
    expect(rA).toEqual(rB);
  });

  it("handles insufficient data safely", () => {
    const res = evaluateProgression({ config: baseBarbell, sessions: [] });
    expect(res.action).toBe("hold");
    expect(res.confidence).toBe("insufficient_data");
    expect(res.recommendedWeight).toBeNull();
    expect(res.evidence.sessionsAnalyzed).toBe(0);
  });

  it("follows classic double progression and increases once all sets hit repRangeMax", () => {
    const s1 = makeSession(1, 30, [10, 9, 8]);
    const s2 = makeSession(2, 30, [11, 10, 9]);
    const s3 = makeSession(3, 30, [12, 12, 11]);
    const s4 = makeSession(4, 30, [12, 12, 12]);

    const beforeTop = evaluateProgression({
      config: baseBarbell,
      sessions: [s1, s2, s3],
    });
    expect(beforeTop.action).toBe("maintain");
    expect(beforeTop.recommendedWeight).toBe(30);

    const atTop = evaluateProgression({
      config: baseBarbell,
      sessions: [s1, s2, s3, s4],
    });
    expect(atTop.action).toBe("increase");
    expect(atTop.recommendedWeight).toBe(32.5);
    expect(atTop.recommendedRepMin).toBe(8);
    expect(atTop.recommendedRepMax).toBe(12);
    expect(atTop.recommendedTargetRir).toBe(2);
    expect(atTop.confidence).toBe("high");
    expect(atTop.trend).toBe("improving");
  });

  it("respects RIR and does not increase when top reps were hit near failure vs target RIR", () => {
    const sessions = [
      makeSession(1, 60, [11, 11, 10], { rir: 2 }),
      makeSession(2, 60, [12, 12, 12], { rir: 0 }),
    ];
    const res = evaluateProgression({ config: baseBarbell, sessions });
    expect(res.action).toBe("maintain");
    expect(res.recommendedWeight).toBe(60);
    expect(res.reasoning.toLowerCase()).toContain("rir");
  });

  it("handles missing RIR gracefully with a detail note and lower confidence", () => {
    const sessions = [
      makeSession(1, 40, [11, 11, 10], { rir: null }),
      makeSession(2, 40, [12, 12, 12], { rir: null }),
      makeSession(3, 40, [12, 12, 12], { rir: null }),
    ];
    const res = evaluateProgression({ config: baseBarbell, sessions });
    expect(res.action).toBe("increase");
    expect(res.recommendedWeight).toBe(42.5);
    expect(res.confidence).not.toBe("high");
    expect(res.details.some((d) => d.includes("No RIR"))).toBe(true);
  });

  it("does NOT reduce weight on a single poor session", () => {
    const sessions = [
      makeSession(1, 60, [10, 10, 9]),
      makeSession(2, 60, [6, 5, 5]),
    ];
    const res = evaluateProgression({ config: baseBarbell, sessions });
    expect(res.action).toBe("maintain");
    expect(res.recommendedWeight).toBe(60);
    expect(res.evidence.consecutivePoorSessions).toBe(1);
  });

  it("reduces weight after repeated poor sessions (2+ consecutive)", () => {
    const sessions = [
      makeSession(1, 60, [10, 9, 9]),
      makeSession(2, 60, [7, 6, 6]),
      makeSession(3, 60, [6, 6, 5]),
    ];
    const res = evaluateProgression({ config: baseBarbell, sessions });
    expect(res.action).toBe("reduce");
    expect(res.recommendedWeight).toBeLessThan(60);
    expect(res.evidence.consecutivePoorSessions).toBe(2);
  });

  it("does NOT increase on a single logged strong session or unusual outlier jump", () => {
    const single = evaluateProgression({
      config: baseBarbell,
      sessions: [makeSession(1, 50, [12, 12, 12])],
    });
    expect(single.action).toBe("maintain");

    const outlier = evaluateProgression({
      config: baseBarbell,
      sessions: [
        makeSession(1, 50, [7, 7, 6]),
        makeSession(2, 50, [12, 12, 12]),
      ],
    });
    expect(outlier.action).toBe("maintain");
    expect(outlier.reasoning.toLowerCase()).toContain("jump");
  });

  it("skips unit-mismatched sessions safely and reports a warning", () => {
    const sessions = [
      makeSession(1, 135, [10, 10, 10], { unit: "lb" }),
      makeSession(2, 60, [10, 9, 9], { unit: "kg" }),
    ];
    const res = evaluateProgression({ config: baseBarbell, sessions });
    expect(res.evidence.unitMismatchSkipped).toBe(1);
    expect(res.evidence.sessionsAnalyzed).toBe(1);
    expect(res.evidence.dataWarnings.length).toBeGreaterThan(0);
  });

  it("detects a plateau across 3+ flat sessions at the same weight", () => {
    const sessions = [
      makeSession(1, 60, [9, 9, 8]),
      makeSession(2, 60, [9, 9, 8]),
      makeSession(3, 60, [9, 8, 8]),
    ];
    const res = evaluateProgression({ config: baseBarbell, sessions });
    expect(res.evidence.plateauDetected).toBe(true);
    expect(res.evidence.plateauSessions).toBe(3);
  });

  it("selects distinct strategies for barbell, dumbbell, machine, unilateral, bodyweight, static, cardio", () => {
    expect(resolveProgressionStrategy(baseBarbell)).toBe("double_progression_barbell");
    expect(
      resolveProgressionStrategy({ ...baseBarbell, equipment: "dumbbell" })
    ).toBe("double_progression_dumbbell");
    expect(
      resolveProgressionStrategy({ ...baseBarbell, equipment: "chest_press_machine" })
    ).toBe("double_progression_machine");
    expect(
      resolveProgressionStrategy({
        ...baseBarbell,
        equipment: "dumbbell",
        isUnilateral: true,
      })
    ).toBe("unilateral_double_progression");
    expect(
      resolveProgressionStrategy({
        ...baseBarbell,
        equipment: null,
        isBodyweight: true,
      })
    ).toBe("bodyweight_reps");
    expect(
      resolveProgressionStrategy({
        ...baseBarbell,
        forceType: "static",
        equipment: null,
        isBodyweight: true,
      })
    ).toBe("static_hold");
    expect(
      resolveProgressionStrategy({
        ...baseBarbell,
        category: "cardio",
        equipment: "treadmill",
      })
    ).toBe("cardio_duration");
  });

  it("handles bodyweight, static hold, and cardio duration progressions", () => {
    const bwConfig: ExerciseConfig = {
      ...baseBarbell,
      exerciseId: "push-up",
      equipment: null,
      isBodyweight: true,
      weightIncrement: null,
    };
    const bwRes = evaluateProgression({
      config: bwConfig,
      sessions: [
        makeSession(1, null, [11, 11, 10]),
        makeSession(2, null, [12, 12, 12]),
      ],
    });
    expect(bwRes.strategy).toBe("bodyweight_reps");
    expect(bwRes.action).toBe("increase");
    expect(bwRes.recommendedRepMax).toBeGreaterThan(12);

    const staticConfig: ExerciseConfig = {
      ...baseBarbell,
      exerciseId: "plank",
      forceType: "static",
      equipment: null,
      isBodyweight: true,
      targetDurationSeconds: 45,
    };
    const staticRes = evaluateProgression({
      config: staticConfig,
      sessions: [
        makeSession(1, null, [null], { duration: 40 }),
        makeSession(2, null, [null], { duration: 45 }),
      ],
    });
    expect(staticRes.strategy).toBe("static_hold");
    expect(staticRes.action).toBe("increase");
    expect(staticRes.recommendedDurationSeconds).toBe(50);

    const cardioConfig: ExerciseConfig = {
      ...baseBarbell,
      exerciseId: "treadmill",
      category: "cardio",
      equipment: "treadmill",
      targetDurationSeconds: 1200,
    };
    const cardioRes = evaluateProgression({
      config: cardioConfig,
      sessions: [
        makeSession(1, null, [null], { duration: 1200 }),
        makeSession(2, null, [null], { duration: 1200 }),
      ],
    });
    expect(cardioRes.strategy).toBe("cardio_duration");
    expect(cardioRes.action).toBe("increase");
    expect(cardioRes.recommendedDurationSeconds).toBe(1380);
  });
});
