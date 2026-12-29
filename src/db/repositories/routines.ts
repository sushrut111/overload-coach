import { db, type OverloadCoachDB } from "../database";
import type { RoutineExerciseRecord, RoutineRecord } from "../schema";
import { createId } from "@/lib/utils";

export interface RoutineWithExercises {
  routine: RoutineRecord;
  exercises: RoutineExerciseRecord[];
}

export interface RoutineExerciseInput {
  id?: string;
  exerciseId: string;
  targetSets: number;
  repRangeMin: number;
  repRangeMax: number;
  targetRir: number | null;
  weightIncrement: number;
  restSeconds: number;
  notes: string;
}

export interface SaveRoutineInput {
  id?: string;
  name: string;
  description: string;
  tags?: string[];
  exercises: RoutineExerciseInput[];
}

export async function listRoutinesWithExercises(
  database: OverloadCoachDB = db
): Promise<RoutineWithExercises[]> {
  const [routines, allExercises] = await Promise.all([
    database.routines.orderBy("updatedAt").reverse().toArray(),
    database.routineExercises.toArray(),
  ]);

  const byRoutine = new Map<string, RoutineExerciseRecord[]>();
  for (const item of allExercises) {
    const bucket = byRoutine.get(item.routineId) ?? [];
    bucket.push(item);
    byRoutine.set(item.routineId, bucket);
  }

  return routines.map((routine) => ({
    routine,
    exercises: (byRoutine.get(routine.id) ?? []).sort((a, b) => a.orderIndex - b.orderIndex),
  }));
}

export async function getRoutineWithExercises(
  routineId: string,
  database: OverloadCoachDB = db
): Promise<RoutineWithExercises | null> {
  const routine = await database.routines.get(routineId);
  if (!routine) return null;
  const exercises = await database.routineExercises
    .where("routineId")
    .equals(routineId)
    .toArray();
  exercises.sort((a, b) => a.orderIndex - b.orderIndex);
  return { routine, exercises };
}

export async function saveRoutine(
  input: SaveRoutineInput,
  database: OverloadCoachDB = db
): Promise<RoutineWithExercises> {
  const now = new Date().toISOString();
  const routineId = input.id ?? createId("routine");

  return database.transaction(
    "rw",
    database.routines,
    database.routineExercises,
    async () => {
      const existing = input.id ? await database.routines.get(input.id) : undefined;
      const routine: RoutineRecord = {
        id: routineId,
        name: input.name.trim(),
        description: input.description.trim(),
        tags: input.tags ?? existing?.tags ?? [],
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      await database.routines.put(routine);

      await database.routineExercises.where("routineId").equals(routineId).delete();
      const exercises: RoutineExerciseRecord[] = input.exercises.map((item, idx) => ({
        id: item.id ?? createId("re"),
        routineId,
        exerciseId: item.exerciseId,
        orderIndex: idx,
        targetSets: item.targetSets,
        repRangeMin: item.repRangeMin,
        repRangeMax: item.repRangeMax,
        targetRir: item.targetRir,
        weightIncrement: item.weightIncrement,
        restSeconds: item.restSeconds,
        notes: item.notes.trim(),
      }));
      if (exercises.length > 0) {
        await database.routineExercises.bulkPut(exercises);
      }
      return { routine, exercises };
    }
  );
}

export async function duplicateRoutine(
  routineId: string,
  database: OverloadCoachDB = db
): Promise<RoutineWithExercises | null> {
  const source = await getRoutineWithExercises(routineId, database);
  if (!source) return null;
  return saveRoutine(
    {
      name: `${source.routine.name} (Copy)`,
      description: source.routine.description,
      tags: [...source.routine.tags],
      exercises: source.exercises.map((e) => ({
        exerciseId: e.exerciseId,
        targetSets: e.targetSets,
        repRangeMin: e.repRangeMin,
        repRangeMax: e.repRangeMax,
        targetRir: e.targetRir,
        weightIncrement: e.weightIncrement,
        restSeconds: e.restSeconds,
        notes: e.notes,
      })),
    },
    database
  );
}

export async function deleteRoutine(
  routineId: string,
  database: OverloadCoachDB = db
): Promise<void> {
  await database.transaction(
    "rw",
    database.routines,
    database.routineExercises,
    async () => {
      await database.routineExercises.where("routineId").equals(routineId).delete();
      await database.routines.delete(routineId);
    }
  );
}
