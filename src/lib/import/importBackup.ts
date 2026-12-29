import { db, type OverloadCoachDB } from "@/db/database";
import {
  BACKUP_APP_ID,
  BACKUP_SCHEMA_VERSION,
  backupPayloadSchema,
  type BackupPayload,
} from "@/lib/validation/schemas";

export type ImportMode = "merge" | "replace";

export interface ParseBackupResult {
  ok: boolean;
  payload?: BackupPayload;
  error?: string;
}

export interface ImportSummary {
  customExercises: number;
  routines: number;
  workouts: number;
  workoutSets: number;
  progressionRecommendations: number;
}

export function parseBackupJson(rawText: string): ParseBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: "File is not valid JSON." };
  }

  if (typeof parsed !== "object" || parsed === null) {
    return { ok: false, error: "Backup file must contain a JSON object." };
  }

  const candidate = parsed as Record<string, unknown>;
  if (candidate.app !== BACKUP_APP_ID) {
    return {
      ok: false,
      error: "This file does not appear to be an Overload Coach backup.",
    };
  }
  if (
    typeof candidate.backupVersion !== "number" ||
    candidate.backupVersion !== BACKUP_SCHEMA_VERSION
  ) {
    return {
      ok: false,
      error: `Unsupported backup version (${String(candidate.backupVersion)}). Expected version ${BACKUP_SCHEMA_VERSION}.`,
    };
  }

  const result = backupPayloadSchema.safeParse(parsed);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const path = firstIssue?.path.join(".") || "root";
    return {
      ok: false,
      error: `Invalid backup data at "${path}": ${firstIssue?.message ?? "schema mismatch"}.`,
    };
  }

  return { ok: true, payload: result.data };
}

export async function importBackupPayload(
  payload: BackupPayload,
  mode: ImportMode,
  database: OverloadCoachDB = db
): Promise<ImportSummary> {
  const { data } = payload;
  await database.transaction(
    "rw",
    [
      database.customExercises,
      database.routines,
      database.routineExercises,
      database.workouts,
      database.workoutExercises,
      database.workoutSets,
      database.progressionRecommendations,
      database.userSettings,
    ],
    async () => {
      if (mode === "replace") {
        await Promise.all([
          database.customExercises.clear(),
          database.routines.clear(),
          database.routineExercises.clear(),
          database.workouts.clear(),
          database.workoutExercises.clear(),
          database.workoutSets.clear(),
          database.progressionRecommendations.clear(),
        ]);
      }

      if (data.customExercises.length > 0) {
        await database.customExercises.bulkPut(data.customExercises);
      }
      if (data.routines.length > 0) {
        await database.routines.bulkPut(data.routines);
      }
      if (data.routineExercises.length > 0) {
        await database.routineExercises.bulkPut(data.routineExercises);
      }
      if (data.workouts.length > 0) {
        await database.workouts.bulkPut(data.workouts);
      }
      if (data.workoutExercises.length > 0) {
        await database.workoutExercises.bulkPut(data.workoutExercises);
      }
      if (data.workoutSets.length > 0) {
        await database.workoutSets.bulkPut(data.workoutSets);
      }
      if (data.progressionRecommendations.length > 0) {
        await database.progressionRecommendations.bulkPut(
          data.progressionRecommendations
        );
      }
      if (data.userSettings) {
        await database.userSettings.put(data.userSettings);
      }
    }
  );

  return {
    customExercises: data.customExercises.length,
    routines: data.routines.length,
    workouts: data.workouts.length,
    workoutSets: data.workoutSets.length,
    progressionRecommendations: data.progressionRecommendations.length,
  };
}
