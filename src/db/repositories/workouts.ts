import { db, type OverloadCoachDB } from "../database";
import type {
  Exercise,
  SetType,
  WeightUnit,
  WorkoutExerciseRecord,
  WorkoutRecord,
  WorkoutSetRecord,
} from "../schema";
import { createId } from "@/lib/utils";
import { getRoutineWithExercises } from "./routines";

export interface WorkoutExerciseDetail extends WorkoutExerciseRecord {
  sets: WorkoutSetRecord[];
}

export interface WorkoutDetail {
  workout: WorkoutRecord;
  exercises: WorkoutExerciseDetail[];
}

export interface PreviousExerciseSession {
  workoutId: string;
  completedAt: string;
  unit: WeightUnit;
  sets: WorkoutSetRecord[];
}

function hydrateWorkout(
  workout: WorkoutRecord,
  exercises: WorkoutExerciseRecord[],
  sets: WorkoutSetRecord[]
): WorkoutDetail {
  const setsByEx = new Map<string, WorkoutSetRecord[]>();
  for (const s of sets) {
    const bucket = setsByEx.get(s.workoutExerciseId) ?? [];
    bucket.push(s);
    setsByEx.set(s.workoutExerciseId, bucket);
  }
  const sortedExercises = [...exercises]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((ex) => ({
      ...ex,
      sets: (setsByEx.get(ex.id) ?? []).sort((a, b) => a.setNumber - b.setNumber),
    }));
  return { workout, exercises: sortedExercises };
}

export async function getActiveWorkout(
  database: OverloadCoachDB = db
): Promise<WorkoutDetail | null> {
  const active = await database.workouts
    .where("status")
    .equals("in_progress")
    .first();
  if (!active) return null;
  return getWorkoutDetail(active.id, database);
}

export async function getWorkoutDetail(
  workoutId: string,
  database: OverloadCoachDB = db
): Promise<WorkoutDetail | null> {
  const workout = await database.workouts.get(workoutId);
  if (!workout) return null;
  const [exercises, sets] = await Promise.all([
    database.workoutExercises.where("workoutId").equals(workoutId).toArray(),
    database.workoutSets.where("workoutId").equals(workoutId).toArray(),
  ]);
  return hydrateWorkout(workout, exercises, sets);
}

export async function listCompletedWorkouts(
  database: OverloadCoachDB = db
): Promise<WorkoutDetail[]> {
  const workouts = await database.workouts
    .where("status")
    .equals("completed")
    .toArray();
  workouts.sort((a, b) => {
    const tA = new Date(a.completedAt ?? a.startedAt).getTime();
    const tB = new Date(b.completedAt ?? b.startedAt).getTime();
    return tB - tA;
  });

  if (workouts.length === 0) return [];
  const ids = new Set(workouts.map((w) => w.id));
  const [allExercises, allSets] = await Promise.all([
    database.workoutExercises.filter((e) => ids.has(e.workoutId)).toArray(),
    database.workoutSets.filter((s) => ids.has(s.workoutId)).toArray(),
  ]);

  const exByW = new Map<string, WorkoutExerciseRecord[]>();
  for (const e of allExercises) {
    const arr = exByW.get(e.workoutId) ?? [];
    arr.push(e);
    exByW.set(e.workoutId, arr);
  }
  const setsByW = new Map<string, WorkoutSetRecord[]>();
  for (const s of allSets) {
    const arr = setsByW.get(s.workoutId) ?? [];
    arr.push(s);
    setsByW.set(s.workoutId, arr);
  }

  return workouts.map((w) =>
    hydrateWorkout(w, exByW.get(w.id) ?? [], setsByW.get(w.id) ?? [])
  );
}

export async function getLastCompletedSessionForExercise(
  exerciseId: string,
  excludeWorkoutId?: string,
  database: OverloadCoachDB = db
): Promise<PreviousExerciseSession | null> {
  const sets = await database.workoutSets
    .where("exerciseId")
    .equals(exerciseId)
    .toArray();
  if (sets.length === 0) return null;

  const workoutIds = [...new Set(sets.map((s) => s.workoutId))].filter(
    (id) => id !== excludeWorkoutId
  );
  if (workoutIds.length === 0) return null;

  const workouts = await database.workouts.bulkGet(workoutIds);
  const completed = workouts
    .filter((w): w is WorkoutRecord => Boolean(w && w.status === "completed"))
    .sort((a, b) => {
      const tA = new Date(a.completedAt ?? a.startedAt).getTime();
      const tB = new Date(b.completedAt ?? b.startedAt).getTime();
      return tB - tA;
    });

  for (const w of completed) {
    const workoutSets = sets
      .filter((s) => s.workoutId === w.id && s.completed)
      .sort((a, b) => a.setNumber - b.setNumber);
    if (workoutSets.length > 0) {
      return {
        workoutId: w.id,
        completedAt: w.completedAt ?? w.startedAt,
        unit: w.unit,
        sets: workoutSets,
      };
    }
  }
  return null;
}

export async function startBlankWorkout(
  options: { name?: string; unit: WeightUnit },
  database: OverloadCoachDB = db
): Promise<WorkoutDetail> {
  const existing = await getActiveWorkout(database);
  if (existing) return existing;

  const now = new Date().toISOString();
  const workout: WorkoutRecord = {
    id: createId("workout"),
    routineId: null,
    name: options.name?.trim() || "Quick Workout",
    status: "in_progress",
    startedAt: now,
    completedAt: null,
    durationSeconds: null,
    unit: options.unit,
    notes: "",
  };
  await database.workouts.add(workout);
  return { workout, exercises: [] };
}

export async function startWorkoutFromRoutine(
  routineId: string,
  options: { unit: WeightUnit; exerciseMap: Map<string, Exercise> },
  database: OverloadCoachDB = db
): Promise<WorkoutDetail> {
  const existing = await getActiveWorkout(database);
  if (existing) return existing;

  const source = await getRoutineWithExercises(routineId, database);
  if (!source) {
    throw new Error(`Routine not found: ${routineId}`);
  }

  const now = new Date().toISOString();
  const workoutId = createId("workout");

  const workout: WorkoutRecord = {
    id: workoutId,
    routineId: source.routine.id,
    name: source.routine.name,
    status: "in_progress",
    startedAt: now,
    completedAt: null,
    durationSeconds: null,
    unit: options.unit,
    notes: "",
  };

  const workoutExercises: WorkoutExerciseRecord[] = [];
  const workoutSets: WorkoutSetRecord[] = [];

  for (const [idx, item] of source.exercises.entries()) {
    const meta = options.exerciseMap.get(item.exerciseId);
    const prev = await getLastCompletedSessionForExercise(
      item.exerciseId,
      workoutId,
      database
    );
    const prevWorkingSets = prev?.sets.filter((s) => s.setType === "working") ?? [];
    const lastWorkingWeight =
      prevWorkingSets.length > 0
        ? prevWorkingSets[prevWorkingSets.length - 1].weight
        : null;

    const weId = createId("we");
    workoutExercises.push({
      id: weId,
      workoutId,
      exerciseId: item.exerciseId,
      exerciseNameSnapshot: meta?.name ?? item.exerciseId,
      orderIndex: idx,
      targetSets: item.targetSets,
      repRangeMin: item.repRangeMin,
      repRangeMax: item.repRangeMax,
      targetRir: item.targetRir,
      weightIncrement: item.weightIncrement,
      restSeconds: item.restSeconds,
      notes: item.notes,
    });

    const numSets = Math.max(1, item.targetSets);
    for (let s = 1; s <= numSets; s++) {
      workoutSets.push({
        id: createId("set"),
        workoutId,
        workoutExerciseId: weId,
        exerciseId: item.exerciseId,
        setNumber: s,
        weight: lastWorkingWeight,
        reps: null,
        rir: null,
        durationSeconds: null,
        setType: "working",
        completed: false,
        timestamp: now,
        notes: "",
      });
    }
  }

  await database.transaction(
    "rw",
    database.workouts,
    database.workoutExercises,
    database.workoutSets,
    async () => {
      await database.workouts.add(workout);
      if (workoutExercises.length > 0) {
        await database.workoutExercises.bulkAdd(workoutExercises);
      }
      if (workoutSets.length > 0) {
        await database.workoutSets.bulkAdd(workoutSets);
      }
    }
  );

  return hydrateWorkout(workout, workoutExercises, workoutSets);
}

export async function startWorkoutFromHistory(
  sourceWorkoutId: string,
  options: { unit: WeightUnit },
  database: OverloadCoachDB = db
): Promise<WorkoutDetail> {
  const existing = await getActiveWorkout(database);
  if (existing) return existing;

  const source = await getWorkoutDetail(sourceWorkoutId, database);
  if (!source) {
    throw new Error(`Workout not found: ${sourceWorkoutId}`);
  }

  const now = new Date().toISOString();
  const workoutId = createId("workout");
  const workout: WorkoutRecord = {
    id: workoutId,
    routineId: source.workout.routineId,
    name: source.workout.name,
    status: "in_progress",
    startedAt: now,
    completedAt: null,
    durationSeconds: null,
    unit: options.unit,
    notes: "",
  };

  const workoutExercises: WorkoutExerciseRecord[] = [];
  const workoutSets: WorkoutSetRecord[] = [];

  for (const [idx, ex] of source.exercises.entries()) {
    const weId = createId("we");
    workoutExercises.push({
      id: weId,
      workoutId,
      exerciseId: ex.exerciseId,
      exerciseNameSnapshot: ex.exerciseNameSnapshot,
      orderIndex: idx,
      targetSets: ex.targetSets,
      repRangeMin: ex.repRangeMin,
      repRangeMax: ex.repRangeMax,
      targetRir: ex.targetRir,
      weightIncrement: ex.weightIncrement,
      restSeconds: ex.restSeconds,
      notes: ex.notes,
    });

    const baseSets = ex.sets.length > 0 ? ex.sets : [];
    const count = Math.max(1, baseSets.length);
    for (let i = 0; i < count; i++) {
      const ref = baseSets[i];
      workoutSets.push({
        id: createId("set"),
        workoutId,
        workoutExerciseId: weId,
        exerciseId: ex.exerciseId,
        setNumber: i + 1,
        weight: ref?.weight ?? null,
        reps: null,
        rir: null,
        durationSeconds: null,
        setType: ref?.setType ?? "working",
        completed: false,
        timestamp: now,
        notes: "",
      });
    }
  }

  await database.transaction(
    "rw",
    database.workouts,
    database.workoutExercises,
    database.workoutSets,
    async () => {
      await database.workouts.add(workout);
      if (workoutExercises.length > 0) {
        await database.workoutExercises.bulkAdd(workoutExercises);
      }
      if (workoutSets.length > 0) {
        await database.workoutSets.bulkAdd(workoutSets);
      }
    }
  );

  return hydrateWorkout(workout, workoutExercises, workoutSets);
}

export async function updateWorkoutMeta(
  workoutId: string,
  patch: Partial<Pick<WorkoutRecord, "name" | "notes" | "unit">>,
  database: OverloadCoachDB = db
): Promise<void> {
  await database.workouts.update(workoutId, patch);
}

export async function addExerciseToWorkout(
  workoutId: string,
  exercise: Exercise,
  defaults: { restSeconds: number; weightIncrement: number },
  database: OverloadCoachDB = db
): Promise<WorkoutExerciseDetail> {
  const existing = await database.workoutExercises
    .where("workoutId")
    .equals(workoutId)
    .toArray();
  const nextOrder =
    existing.length > 0 ? Math.max(...existing.map((e) => e.orderIndex)) + 1 : 0;

  const prev = await getLastCompletedSessionForExercise(
    exercise.id,
    workoutId,
    database
  );
  const lastWorkingWeight =
    prev?.sets.filter((s) => s.setType === "working").slice(-1)[0]?.weight ?? null;

  const now = new Date().toISOString();
  const we: WorkoutExerciseRecord = {
    id: createId("we"),
    workoutId,
    exerciseId: exercise.id,
    exerciseNameSnapshot: exercise.name,
    orderIndex: nextOrder,
    targetSets: 3,
    repRangeMin: 8,
    repRangeMax: 12,
    targetRir: 2,
    weightIncrement: defaults.weightIncrement,
    restSeconds: defaults.restSeconds,
    notes: "",
  };
  const firstSet: WorkoutSetRecord = {
    id: createId("set"),
    workoutId,
    workoutExerciseId: we.id,
    exerciseId: exercise.id,
    setNumber: 1,
    weight: lastWorkingWeight,
    reps: null,
    rir: null,
    durationSeconds: null,
    setType: "working",
    completed: false,
    timestamp: now,
    notes: "",
  };

  await database.transaction(
    "rw",
    database.workoutExercises,
    database.workoutSets,
    async () => {
      await database.workoutExercises.add(we);
      await database.workoutSets.add(firstSet);
    }
  );
  return { ...we, sets: [firstSet] };
}

export async function removeExerciseFromWorkout(
  workoutExerciseId: string,
  database: OverloadCoachDB = db
): Promise<void> {
  await database.transaction(
    "rw",
    database.workoutExercises,
    database.workoutSets,
    async () => {
      await database.workoutSets
        .where("workoutExerciseId")
        .equals(workoutExerciseId)
        .delete();
      await database.workoutExercises.delete(workoutExerciseId);
    }
  );
}

export async function moveWorkoutExercise(
  workoutId: string,
  workoutExerciseId: string,
  direction: "up" | "down",
  database: OverloadCoachDB = db
): Promise<void> {
  await database.transaction("rw", database.workoutExercises, async () => {
    const list = await database.workoutExercises
      .where("workoutId")
      .equals(workoutId)
      .toArray();
    list.sort((a, b) => a.orderIndex - b.orderIndex);
    const idx = list.findIndex((e) => e.id === workoutExerciseId);
    if (idx === -1) return;
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= list.length) return;
    const [item] = list.splice(idx, 1);
    list.splice(swapIdx, 0, item);
    await Promise.all(
      list.map((e, i) => database.workoutExercises.update(e.id, { orderIndex: i }))
    );
  });
}

export async function updateWorkoutExerciseNotes(
  workoutExerciseId: string,
  notes: string,
  database: OverloadCoachDB = db
): Promise<void> {
  await database.workoutExercises.update(workoutExerciseId, { notes });
}

export async function addSetToWorkoutExercise(
  workoutExerciseId: string,
  database: OverloadCoachDB = db
): Promise<WorkoutSetRecord> {
  const we = await database.workoutExercises.get(workoutExerciseId);
  if (!we) {
    throw new Error(`WorkoutExercise not found: ${workoutExerciseId}`);
  }
  const existing = await database.workoutSets
    .where("workoutExerciseId")
    .equals(workoutExerciseId)
    .toArray();
  existing.sort((a, b) => a.setNumber - b.setNumber);
  const last = existing[existing.length - 1];
  const nextSet: WorkoutSetRecord = {
    id: createId("set"),
    workoutId: we.workoutId,
    workoutExerciseId: we.id,
    exerciseId: we.exerciseId,
    setNumber: existing.length + 1,
    weight: last?.weight ?? null,
    reps: last?.reps ?? null,
    rir: null,
    durationSeconds: null,
    setType: (last?.setType === "warmup" ? "working" : last?.setType ?? "working") as SetType,
    completed: false,
    timestamp: new Date().toISOString(),
    notes: "",
  };
  await database.workoutSets.add(nextSet);
  return nextSet;
}

export async function updateWorkoutSet(
  setId: string,
  patch: Partial<
    Pick<
      WorkoutSetRecord,
      "weight" | "reps" | "rir" | "durationSeconds" | "setType" | "completed" | "notes"
    >
  >,
  database: OverloadCoachDB = db
): Promise<void> {
  const update: Partial<WorkoutSetRecord> = { ...patch };
  if (patch.completed === true) {
    update.timestamp = new Date().toISOString();
  }
  await database.workoutSets.update(setId, update);
}

export async function deleteWorkoutSet(
  setId: string,
  database: OverloadCoachDB = db
): Promise<void> {
  await database.transaction("rw", database.workoutSets, async () => {
    const target = await database.workoutSets.get(setId);
    if (!target) return;
    await database.workoutSets.delete(setId);
    const remaining = await database.workoutSets
      .where("workoutExerciseId")
      .equals(target.workoutExerciseId)
      .toArray();
    remaining.sort((a, b) => a.setNumber - b.setNumber);
    await Promise.all(
      remaining.map((s, i) => database.workoutSets.update(s.id, { setNumber: i + 1 }))
    );
  });
}

export async function completeWorkout(
  workoutId: string,
  database: OverloadCoachDB = db
): Promise<WorkoutRecord> {
  const workout = await database.workouts.get(workoutId);
  if (!workout) {
    throw new Error(`Workout not found: ${workoutId}`);
  }
  const now = new Date();
  const started = new Date(workout.startedAt);
  const durationSeconds = Math.max(
    1,
    Math.round((now.getTime() - started.getTime()) / 1000)
  );
  const updated: WorkoutRecord = {
    ...workout,
    status: "completed",
    completedAt: now.toISOString(),
    durationSeconds,
  };
  await database.workouts.put(updated);
  return updated;
}

export async function deleteWorkout(
  workoutId: string,
  database: OverloadCoachDB = db
): Promise<void> {
  await database.transaction(
    "rw",
    database.workouts,
    database.workoutExercises,
    database.workoutSets,
    async () => {
      await database.workoutSets.where("workoutId").equals(workoutId).delete();
      await database.workoutExercises.where("workoutId").equals(workoutId).delete();
      await database.workouts.delete(workoutId);
    }
  );
}
