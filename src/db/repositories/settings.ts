import { db, type OverloadCoachDB } from "../database";
import type { UserSettingsRecord } from "../schema";

export const DEFAULT_SETTINGS: UserSettingsRecord = {
  id: "default",
  weightUnit: "kg",
  exerciseUnits: {},
  defaultRestSeconds: 90,
  restSoundEnabled: true,
  restVibrationEnabled: true,
  restNotificationsEnabled: false,
  defaultWeightIncrementKg: 2.5,
  theme: "system",
  showExerciseImages: true,
  updatedAt: new Date(0).toISOString(),
};

export async function getUserSettings(
  database: OverloadCoachDB = db
): Promise<UserSettingsRecord> {
  const existing = await database.userSettings.get("default");
  return existing
    ? { ...DEFAULT_SETTINGS, ...existing, exerciseUnits: existing.exerciseUnits ?? {} }
    : { ...DEFAULT_SETTINGS };
}

export async function updateUserSettings(
  patch: Partial<Omit<UserSettingsRecord, "id">>,
  database: OverloadCoachDB = db
): Promise<UserSettingsRecord> {
  const current = await getUserSettings(database);
  const next: UserSettingsRecord = {
    ...current,
    ...patch,
    id: "default",
    updatedAt: new Date().toISOString(),
  };
  await database.userSettings.put(next);
  return next;
}

export async function setExerciseUnit(
  exerciseId: string,
  unit: "kg" | "lb",
  database: OverloadCoachDB = db
): Promise<UserSettingsRecord> {
  const current = await getUserSettings(database);
  return updateUserSettings(
    {
      exerciseUnits: {
        ...(current.exerciseUnits ?? {}),
        [exerciseId]: unit,
      },
    },
    database
  );
}
