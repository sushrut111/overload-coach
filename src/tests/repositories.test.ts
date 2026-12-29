import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OverloadCoachDB } from "@/db/database";
import {
  addExerciseToWorkout,
  addSetToWorkoutExercise,
  completeWorkout,
  createCustomExercise,
  deleteCustomExercise,
  deleteRoutine,
  deleteWorkout,
  deleteWorkoutSet,
  duplicateRoutine,
  getActiveWorkout,
  getLastCompletedSessionForExercise,
  getUserSettings,
  listCompletedWorkouts,
  listCustomExercises,
  listRoutinesWithExercises,
  moveWorkoutExercise,
  saveRoutine,
  startBlankWorkout,
  startWorkoutFromHistory,
  startWorkoutFromRoutine,
  updateCustomExercise,
  updateUserSettings,
  updateWorkoutSet,
} from "@/db/repositories";
import { REPDB_EXERCISES } from "@/data/exercise-catalogue";
import { buildExerciseMap } from "@/features/exercises/catalogue";

let testDb: OverloadCoachDB;

beforeEach(() => {
  testDb = new OverloadCoachDB(`OverloadCoachTest_${Math.random().toString(36).slice(2)}`);
});

afterEach(async () => {
  await testDb.delete();
});

describe("IndexedDB repositories", () => {
  it("persists and updates user settings", async () => {
    const initial = await getUserSettings(testDb);
    expect(initial.weightUnit).toBe("kg");

    const updated = await updateUserSettings(
      { weightUnit: "lb", defaultRestSeconds: 120, theme: "dark" },
      testDb
    );
    expect(updated.weightUnit).toBe("lb");
    expect(updated.defaultRestSeconds).toBe(120);
    expect(updated.theme).toBe("dark");

    const reloaded = await getUserSettings(testDb);
    expect(reloaded).toEqual(updated);
  });

  it("handles custom exercise CRUD", async () => {
    const created = await createCustomExercise(
      {
        name: "My Belt Squat",
        aliases: ["pit shark"],
        description: "Hip-loaded squat",
        category: "strength",
        forceType: "push",
        mechanic: "compound",
        difficulty: "intermediate",
        bodyPart: "upper_legs",
        equipment: "belt_squat",
        primaryMuscles: ["quadriceps"],
        secondaryMuscles: ["gluteus_maximus"],
        goals: [],
        tags: ["custom"],
        isUnilateral: false,
        isBodyweight: false,
        instructions: ["Stand tall and squat."],
        tips: [],
        met: null,
        variationGroup: null,
        images: null,
      },
      testDb
    );
    expect(created.isCustom).toBe(true);

    await updateCustomExercise(created.id, { name: "Belt Squat (Machine)" }, testDb);
    const list = await listCustomExercises(testDb);
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe("Belt Squat (Machine)");

    await deleteCustomExercise(created.id, testDb);
    expect(await listCustomExercises(testDb)).toHaveLength(0);
  });

  it("creates, edits, duplicates, and deletes routines", async () => {
    const bench = REPDB_EXERCISES.find((e) => e.id === "bench-press") ?? REPDB_EXERCISES[0];
    const squat = REPDB_EXERCISES.find((e) => e.id === "squat") ?? REPDB_EXERCISES[1];

    const saved = await saveRoutine(
      {
        name: "Full Body A",
        description: "Main compounds",
        exercises: [
          {
            exerciseId: squat.id,
            targetSets: 3,
            repRangeMin: 6,
            repRangeMax: 8,
            targetRir: 2,
            weightIncrement: 2.5,
            restSeconds: 150,
            notes: "Control descent",
          },
          {
            exerciseId: bench.id,
            targetSets: 3,
            repRangeMin: 8,
            repRangeMax: 12,
            targetRir: 2,
            weightIncrement: 2.5,
            restSeconds: 120,
            notes: "",
          },
        ],
      },
      testDb
    );

    expect(saved.exercises).toHaveLength(2);
    expect(saved.exercises[0].orderIndex).toBe(0);

    const dup = await duplicateRoutine(saved.routine.id, testDb);
    expect(dup?.routine.name).toBe("Full Body A (Copy)");
    expect(dup?.exercises).toHaveLength(2);

    expect(await listRoutinesWithExercises(testDb)).toHaveLength(2);

    await deleteRoutine(saved.routine.id, testDb);
    expect(await listRoutinesWithExercises(testDb)).toHaveLength(1);
  });

  it("logs a workout from routine, keeps history immutable, and prefills weight on next session", async () => {
    const bench = REPDB_EXERCISES.find((e) => e.id === "bench-press") ?? REPDB_EXERCISES[0];
    const row = REPDB_EXERCISES.find((e) => e.id === "barbell-row") ?? REPDB_EXERCISES[2];
    const exMap = buildExerciseMap([...REPDB_EXERCISES]);

    const routine = await saveRoutine(
      {
        name: "Upper A",
        description: "",
        exercises: [
          {
            exerciseId: bench.id,
            targetSets: 2,
            repRangeMin: 8,
            repRangeMax: 12,
            targetRir: 2,
            weightIncrement: 2.5,
            restSeconds: 90,
            notes: "",
          },
        ],
      },
      testDb
    );

    const w1 = await startWorkoutFromRoutine(
      routine.routine.id,
      { unit: "kg", exerciseMap: exMap },
      testDb
    );
    expect(w1.exercises).toHaveLength(1);
    expect(w1.exercises[0].sets).toHaveLength(2);

    // Add second exercise and test reorder
    const we2 = await addExerciseToWorkout(
      w1.workout.id,
      row,
      { restSeconds: 90, weightIncrement: 2.5 },
      testDb
    );
    await moveWorkoutExercise(w1.workout.id, we2.id, "up", testDb);

    // Log sets for bench
    const [set1, set2] = w1.exercises[0].sets;
    await updateWorkoutSet(
      set1.id,
      { weight: 60, reps: 10, rir: 2, completed: true },
      testDb
    );
    await updateWorkoutSet(
      set2.id,
      { weight: 60, reps: 9, rir: 1, completed: true },
      testDb
    );

    // Add and remove a set
    const set3 = await addSetToWorkoutExercise(w1.exercises[0].id, testDb);
    expect(set3.setNumber).toBe(3);
    await deleteWorkoutSet(set3.id, testDb);

    // Complete workout
    const done1 = await completeWorkout(w1.workout.id, testDb);
    expect(done1.status).toBe("completed");
    expect(await getActiveWorkout(testDb)).toBeNull();

    const history = await listCompletedWorkouts(testDb);
    expect(history).toHaveLength(1);
    expect(history[0].exercises[0].exerciseId).toBe(row.id);

    // Last session lookup
    const prev = await getLastCompletedSessionForExercise(bench.id, undefined, testDb);
    expect(prev?.sets).toHaveLength(2);
    expect(prev?.sets[0].weight).toBe(60);
    expect(prev?.sets[0].reps).toBe(10);

    // Start second workout from routine — should carry over last working weight, NOT overwrite history
    const w2 = await startWorkoutFromRoutine(
      routine.routine.id,
      { unit: "kg", exerciseMap: exMap },
      testDb
    );
    expect(w2.exercises[0].sets[0].weight).toBe(60);
    expect(w2.exercises[0].sets[0].reps).toBeNull();
    expect(w2.exercises[0].sets[0].completed).toBe(false);

    // Update w2 set weight and confirm w1 history is unchanged
    await updateWorkoutSet(w2.exercises[0].sets[0].id, { weight: 62.5 }, testDb);
    const historyAfter = await listCompletedWorkouts(testDb);
    const histBench = historyAfter[0].exercises.find((e) => e.exerciseId === bench.id);
    expect(histBench?.sets[0].weight).toBe(60);

    // Delete w2 and test starting from history
    await deleteWorkout(w2.workout.id, testDb);
    const w3 = await startWorkoutFromHistory(history[0].workout.id, { unit: "kg" }, testDb);
    expect(w3.exercises).toHaveLength(2);
    expect(w3.workout.status).toBe("in_progress");

    await deleteWorkout(w3.workout.id, testDb);
    const blank = await startBlankWorkout({ name: "Test Blank", unit: "kg" }, testDb);
    expect(blank.workout.name).toBe("Test Blank");
  });
});
