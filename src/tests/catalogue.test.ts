import { describe, expect, it } from "vitest";
import { CATALOGUE_META, REPDB_EXERCISES, getRepDbImageUrl } from "@/data/exercise-catalogue";
import {
  filterExercises,
  getAvailableEquipment,
  getAvailableMuscles,
  mergeExercises,
} from "@/features/exercises/catalogue";
import type { CustomExerciseRecord } from "@/db/schema";

describe("RepDB exercise catalogue", () => {
  it("loads all 708 exercises with metadata and attribution", () => {
    expect(CATALOGUE_META.count).toBe(708);
    expect(REPDB_EXERCISES.length).toBe(708);
    expect(CATALOGUE_META.attribution).toContain("RepDB");
    expect(CATALOGUE_META.schemaVersion).toBe(3);
  });

  it("ensures every exercise has required fields and valid image URLs", () => {
    for (const ex of REPDB_EXERCISES) {
      expect(ex.id.length).toBeGreaterThan(0);
      expect(ex.name.length).toBeGreaterThan(0);
      expect(Array.isArray(ex.instructions)).toBe(true);
      expect(ex.instructions.length).toBeGreaterThan(0);
      expect(ex.isCustom).toBe(false);
    }
    const sample = REPDB_EXERCISES.find((e) => e.images?.peak);
    expect(getRepDbImageUrl(sample?.images?.peak)).toMatch(
      /^https:\/\/huggingface\.co\/datasets\/RepDB\/exercise-dataset\/resolve\/main\//
    );
  });

  it("filters by query, muscle, equipment, category, and bodyweight", () => {
    const barbellBench = filterExercises([...REPDB_EXERCISES], {
      query: "bench press",
      equipment: "barbell",
    });
    expect(barbellBench.length).toBeGreaterThan(0);
    expect(barbellBench.every((e) => e.equipment === "barbell")).toBe(true);

    const bw = filterExercises([...REPDB_EXERCISES], {
      equipment: "__bodyweight__",
    });
    expect(bw.length).toBeGreaterThanOrEqual(200);

    const stretching = filterExercises([...REPDB_EXERCISES], {
      category: "stretching",
    });
    expect(stretching.length).toBe(88);

    const muscles = getAvailableMuscles([...REPDB_EXERCISES]);
    const equipment = getAvailableEquipment([...REPDB_EXERCISES]);
    expect(muscles.length).toBeGreaterThan(20);
    expect(equipment.length).toBeGreaterThan(40);
  });

  it("merges custom exercises and supports alias search and source filtering", () => {
    const custom: CustomExerciseRecord = {
      id: "custom_cable_press",
      name: "Single Arm Cable Press",
      aliases: ["SA Press", "Unilateral Cable Chest"],
      description: "Custom unilateral press",
      category: "strength",
      forceType: "push",
      mechanic: "compound",
      difficulty: "intermediate",
      bodyPart: "chest",
      equipment: "cable",
      primaryMuscles: ["pectoralis_major"],
      secondaryMuscles: ["triceps_brachii"],
      goals: [],
      tags: ["custom"],
      isUnilateral: true,
      isBodyweight: false,
      instructions: ["Press forward under control."],
      tips: [],
      met: null,
      variationGroup: null,
      images: null,
      isCustom: true,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };

    const merged = mergeExercises([custom]);
    expect(merged.length).toBe(709);

    const byAlias = filterExercises(merged, { query: "SA Press" });
    expect(byAlias.map((e) => e.id)).toContain("custom_cable_press");

    const customOnly = filterExercises(merged, { source: "custom" });
    expect(customOnly).toHaveLength(1);
    expect(customOnly[0].id).toBe("custom_cable_press");
  });
});
