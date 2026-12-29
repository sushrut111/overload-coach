import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OverloadCoachDB } from "@/db/database";
import {
  completeWorkout,
  createCustomExercise,
  listCompletedWorkouts,
  listCustomExercises,
  listRoutinesWithExercises,
  saveRoutine,
  startWorkoutFromRoutine,
  updateUserSettings,
  updateWorkoutSet,
} from "@/db/repositories";
import { REPDB_EXERCISES } from "@/data/exercise-catalogue";
import { buildExerciseMap } from "@/features/exercises/catalogue";
import { buildBackupPayload } from "@/lib/export/exportBackup";
import { importBackupPayload, parseBackupJson } from "@/lib/import/importBackup";
import { BACKUP_APP_ID, BACKUP_SCHEMA_VERSION } from "@/lib/validation/schemas";

let sourceDb: OverloadCoachDB;
let targetDb: OverloadCoachDB;

beforeEach(() => {
  const rand = Math.random().toString(36).slice(2);
  sourceDb = new OverloadCoachDB(`BackupSource_${rand}`);
  targetDb = new OverloadCoachDB(`BackupTarget_${rand}`);
});

afterEach(async () => {
  await sourceDb.delete();
  await targetDb.delete();
});

describe("JSON backup export and import", () => {
  it("round-trips personal data via JSON export/import", async () => {
    const bench = REPDB_EXERCISES.find((e) => e.id === "bench-press") ?? REPDB_EXERCISES[0];
    const exMap = buildExerciseMap([...REPDB_EXERCISES]);

    await updateUserSettings({ weightUnit: "lb", defaultRestSeconds: 105 }, sourceDb);
    await createCustomExercise(
      {
        name: "Paused Pin Press",
        aliases: [],
        description: "",
        category: "strength",
        forceType: "push",
        mechanic: "compound",
        difficulty: "advanced",
        bodyPart: "chest",
        equipment: "barbell",
        primaryMuscles: ["pectoralis_major"],
        secondaryMuscles: [],
        goals: [],
        tags: ["custom"],
        isUnilateral: false,
        isBodyweight: false,
        instructions: ["Press from pins."],
        tips: [],
        met: null,
        variationGroup: null,
        images: null,
      },
      sourceDb
    );

    const routine = await saveRoutine(
      {
        name: "Push",
        description: "Chest focus",
        exercises: [
          {
            exerciseId: bench.id,
            targetSets: 2,
            repRangeMin: 8,
            repRangeMax: 12,
            targetRir: 2,
            weightIncrement: 2.5,
            restSeconds: 120,
            notes: "",
          },
        ],
      },
      sourceDb
    );

    const w = await startWorkoutFromRoutine(
      routine.routine.id,
      { unit: "lb", exerciseMap: exMap },
      sourceDb
    );
    await updateWorkoutSet(
      w.exercises[0].sets[0].id,
      { weight: 135, reps: 10, rir: 2, completed: true },
      sourceDb
    );
    await completeWorkout(w.workout.id, sourceDb);

    const payload = await buildBackupPayload(sourceDb);
    expect(payload.app).toBe(BACKUP_APP_ID);
    expect(payload.backupVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(payload.data.workouts).toHaveLength(1);
    expect(payload.data.routines).toHaveLength(1);
    expect(payload.data.customExercises).toHaveLength(1);

    const parsed = parseBackupJson(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);

    // Import into clean target DB
    const summary = await importBackupPayload(parsed.payload!, "replace", targetDb);
    expect(summary.workouts).toBe(1);
    expect(summary.routines).toBe(1);
    expect(summary.customExercises).toBe(1);
    expect(summary.workoutSets).toBe(2);

    expect(await listCompletedWorkouts(targetDb)).toHaveLength(1);
    expect(await listRoutinesWithExercises(targetDb)).toHaveLength(1);
    expect(await listCustomExercises(targetDb)).toHaveLength(1);
  });

  it("rejects corrupt JSON, wrong app id, unsupported version, and invalid records", () => {
    expect(parseBackupJson("{not json").ok).toBe(false);
    expect(parseBackupJson("[]").ok).toBe(false);
    expect(
      parseBackupJson(
        JSON.stringify({ app: "other-app", backupVersion: 1, exportedAt: "", catalogueVersion: "", data: {} })
      ).ok
    ).toBe(false);
    expect(
      parseBackupJson(
        JSON.stringify({
          app: BACKUP_APP_ID,
          backupVersion: 99,
          exportedAt: "",
          catalogueVersion: "",
          data: {},
        })
      ).ok
    ).toBe(false);
    expect(
      parseBackupJson(
        JSON.stringify({
          app: BACKUP_APP_ID,
          backupVersion: BACKUP_SCHEMA_VERSION,
          exportedAt: "2026-12-01T00:00:00.000Z",
          catalogueVersion: "v3",
          data: {
            workouts: [{ id: "w1", name: "" }],
          },
        })
      ).ok
    ).toBe(false);
  });
});
