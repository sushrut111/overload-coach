import { db, type OverloadCoachDB } from "../database";
import type { CustomExerciseRecord } from "../schema";
import { createId } from "@/lib/utils";

export type CustomExerciseInput = Omit<
  CustomExerciseRecord,
  "id" | "isCustom" | "createdAt" | "updatedAt"
>;

export async function listCustomExercises(
  database: OverloadCoachDB = db
): Promise<CustomExerciseRecord[]> {
  return database.customExercises.orderBy("name").toArray();
}

export async function getCustomExercise(
  id: string,
  database: OverloadCoachDB = db
): Promise<CustomExerciseRecord | undefined> {
  return database.customExercises.get(id);
}

export async function createCustomExercise(
  input: CustomExerciseInput,
  database: OverloadCoachDB = db
): Promise<CustomExerciseRecord> {
  const now = new Date().toISOString();
  const slug = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  const record: CustomExerciseRecord = {
    ...input,
    id: createId(slug ? `custom_${slug}` : "custom"),
    isCustom: true,
    createdAt: now,
    updatedAt: now,
  };
  await database.customExercises.add(record);
  return record;
}

export async function updateCustomExercise(
  id: string,
  patch: Partial<CustomExerciseInput>,
  database: OverloadCoachDB = db
): Promise<CustomExerciseRecord> {
  const existing = await database.customExercises.get(id);
  if (!existing) {
    throw new Error(`Custom exercise not found: ${id}`);
  }
  const updated: CustomExerciseRecord = {
    ...existing,
    ...patch,
    id: existing.id,
    isCustom: true,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
  };
  await database.customExercises.put(updated);
  return updated;
}

export async function deleteCustomExercise(
  id: string,
  database: OverloadCoachDB = db
): Promise<void> {
  await database.customExercises.delete(id);
}
