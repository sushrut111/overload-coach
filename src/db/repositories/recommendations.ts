import { db, type OverloadCoachDB } from "../database";
import type { ProgressionRecommendationRecord } from "../schema";
import type {
  HistoricalSessionInput,
  ProgressionInput,
  ProgressionResult,
} from "@/features/progression";
import { createId } from "@/lib/utils";

export async function saveProgressionRecommendation(
  input: ProgressionInput,
  result: ProgressionResult,
  options?: { workoutId?: string | null },
  database: OverloadCoachDB = db
): Promise<ProgressionRecommendationRecord> {
  const record: ProgressionRecommendationRecord = {
    id: createId("rec"),
    exerciseId: result.exerciseId,
    workoutId: options?.workoutId ?? null,
    createdAt: new Date().toISOString(),
    action: result.action,
    recommendedWeight: result.recommendedWeight,
    recommendedRepMin: result.recommendedRepMin,
    recommendedRepMax: result.recommendedRepMax,
    recommendedDurationSeconds: result.recommendedDurationSeconds,
    strategy: result.strategy,
    engineVersion: result.engineVersion,
    confidence: result.confidence,
    reasoning: result.reasoning,
    inputsJson: JSON.stringify(input),
    overridden: false,
    overrideWeight: null,
    overrideNote: null,
  };
  await database.progressionRecommendations.add(record);
  return record;
}

export async function overrideRecommendation(
  id: string,
  override: { overrideWeight: number | null; overrideNote: string },
  database: OverloadCoachDB = db
): Promise<ProgressionRecommendationRecord> {
  const existing = await database.progressionRecommendations.get(id);
  if (!existing) {
    throw new Error(`Recommendation not found: ${id}`);
  }
  const updated: ProgressionRecommendationRecord = {
    ...existing,
    overridden: true,
    overrideWeight: override.overrideWeight,
    overrideNote: override.overrideNote.trim() || null,
  };
  await database.progressionRecommendations.put(updated);
  return updated;
}

export async function listRecommendationsForExercise(
  exerciseId: string,
  database: OverloadCoachDB = db
): Promise<ProgressionRecommendationRecord[]> {
  const rows = await database.progressionRecommendations
    .where("exerciseId")
    .equals(exerciseId)
    .toArray();
  return rows.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function listAllRecommendations(
  database: OverloadCoachDB = db
): Promise<ProgressionRecommendationRecord[]> {
  const rows = await database.progressionRecommendations.toArray();
  return rows.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function getExerciseSessionsForProgression(
  exerciseId: string,
  database: OverloadCoachDB = db
): Promise<HistoricalSessionInput[]> {
  const sets = await database.workoutSets
    .where("exerciseId")
    .equals(exerciseId)
    .toArray();
  if (sets.length === 0) return [];

  const workoutIds = [...new Set(sets.map((s) => s.workoutId))];
  const workouts = await database.workouts.bulkGet(workoutIds);

  const sessions: HistoricalSessionInput[] = [];
  for (const w of workouts) {
    if (!w || w.status !== "completed") continue;
    const wSets = sets
      .filter((s) => s.workoutId === w.id)
      .sort((a, b) => a.setNumber - b.setNumber)
      .map((s) => ({
        weight: s.weight,
        reps: s.reps,
        rir: s.rir,
        durationSeconds: s.durationSeconds,
        setType: s.setType,
        completed: s.completed,
      }));
    if (wSets.length > 0) {
      sessions.push({
        workoutId: w.id,
        completedAt: w.completedAt ?? w.startedAt,
        unit: w.unit,
        sets: wSets,
      });
    }
  }

  return sessions.sort(
    (a, b) => new Date(a.completedAt).getTime() - new Date(b.completedAt).getTime()
  );
}
