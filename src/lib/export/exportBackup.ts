import { db, type OverloadCoachDB } from "@/db/database";
import { CATALOGUE_META } from "@/data/exercise-catalogue";
import {
  BACKUP_APP_ID,
  BACKUP_SCHEMA_VERSION,
  type BackupPayload,
} from "@/lib/validation/schemas";

export async function buildBackupPayload(
  database: OverloadCoachDB = db
): Promise<BackupPayload> {
  const [
    customExercises,
    routines,
    routineExercises,
    workouts,
    workoutExercises,
    workoutSets,
    progressionRecommendations,
    userSettings,
  ] = await Promise.all([
    database.customExercises.toArray(),
    database.routines.toArray(),
    database.routineExercises.toArray(),
    database.workouts.toArray(),
    database.workoutExercises.toArray(),
    database.workoutSets.toArray(),
    database.progressionRecommendations.toArray(),
    database.userSettings.get("default"),
  ]);

  return {
    app: BACKUP_APP_ID,
    backupVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    catalogueVersion: CATALOGUE_META.catalogueVersion,
    data: {
      customExercises,
      routines,
      routineExercises,
      workouts,
      workoutExercises,
      workoutSets,
      progressionRecommendations,
      userSettings: userSettings ?? null,
    },
  };
}

export async function downloadBackupJson(
  database: OverloadCoachDB = db
): Promise<void> {
  const payload = await buildBackupPayload(database);
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const a = document.createElement("a");
  a.href = url;
  a.download = `overload-coach-backup-${dateStamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
