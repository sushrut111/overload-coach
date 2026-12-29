import Dexie, { type EntityTable } from "dexie";
import type {
  CustomExerciseRecord,
  ProgressionRecommendationRecord,
  RoutineExerciseRecord,
  RoutineRecord,
  UserSettingsRecord,
  WorkoutExerciseRecord,
  WorkoutRecord,
  WorkoutSetRecord,
} from "./schema";

export class OverloadCoachDB extends Dexie {
  customExercises!: EntityTable<CustomExerciseRecord, "id">;
  routines!: EntityTable<RoutineRecord, "id">;
  routineExercises!: EntityTable<RoutineExerciseRecord, "id">;
  workouts!: EntityTable<WorkoutRecord, "id">;
  workoutExercises!: EntityTable<WorkoutExerciseRecord, "id">;
  workoutSets!: EntityTable<WorkoutSetRecord, "id">;
  progressionRecommendations!: EntityTable<ProgressionRecommendationRecord, "id">;
  userSettings!: EntityTable<UserSettingsRecord, "id">;

  constructor(name = "OverloadCoachDB") {
    super(name);
    this.version(1).stores({
      customExercises: "id, name, category, bodyPart, equipment, updatedAt",
      routines: "id, name, updatedAt",
      routineExercises: "id, routineId, exerciseId, [routineId+orderIndex]",
      workouts: "id, status, routineId, startedAt, completedAt",
      workoutExercises: "id, workoutId, exerciseId, [workoutId+orderIndex]",
      workoutSets: "id, workoutId, workoutExerciseId, exerciseId, timestamp, completed",
      progressionRecommendations: "id, exerciseId, workoutId, createdAt",
      userSettings: "id",
    });
  }
}

export const db = new OverloadCoachDB();
