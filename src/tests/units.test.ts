import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OverloadCoachDB } from "@/db/database";
import { getUserSettings, setExerciseUnit } from "@/db/repositories/settings";
import {
  fromDisplayWeight,
  resolveExerciseUnit,
  toDisplayWeight,
} from "@/lib/utils";

let testDb: OverloadCoachDB;

beforeEach(() => {
  testDb = new OverloadCoachDB(`UnitsTest_${Math.random().toString(36).slice(2)}`);
});

afterEach(async () => {
  await testDb.delete();
});

describe("per-exercise unit conversion & preferences", () => {
  it("converts Hevy pec-deck kg values cleanly to lb and back", () => {
    expect(toDisplayWeight(13.61, "lb", "kg")).toBe(30);
    expect(toDisplayWeight(22.68, "lb", "kg")).toBe(50);
    expect(toDisplayWeight(4.54, "lb", "kg")).toBe(10);

    expect(fromDisplayWeight(30, "lb", "kg")).toBe(13.61);
    expect(fromDisplayWeight(50, "lb", "kg")).toBe(22.68);
    expect(fromDisplayWeight(10, "lb", "kg")).toBe(4.54);

    expect(toDisplayWeight(60, "kg", "kg")).toBe(60);
    expect(toDisplayWeight(null, "lb", "kg")).toBeNull();
    expect(fromDisplayWeight(null, "lb", "kg")).toBeNull();
  });

  it("persists per-exercise unit toggles independently in IndexedDB", async () => {
    await setExerciseUnit("pec-deck", "lb", testDb);
    const settings = await getUserSettings(testDb);
    expect(resolveExerciseUnit("pec-deck", settings.exerciseUnits, "kg")).toBe("lb");
    expect(resolveExerciseUnit("bench-press", settings.exerciseUnits, "kg")).toBe("kg");
  });
});
