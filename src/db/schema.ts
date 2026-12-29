export type ExerciseCategory =
  | "strength"
  | "stretching"
  | "cardio"
  | "plyometrics"
  | "olympic";

export type ForceType = "push" | "pull" | "static" | "dynamic";

export type Mechanic = "compound" | "isolation";

export type Difficulty = "beginner" | "intermediate" | "advanced";

export type WeightUnit = "kg" | "lb";

export type SetType = "warmup" | "working" | "dropset" | "failure";

export type WorkoutStatus = "in_progress" | "completed";

export type ThemeMode = "system" | "light" | "dark";

export interface ExerciseImages {
  main: string | null;
  start: string | null;
  peak: string | null;
}

export interface Exercise {
  id: string;
  name: string;
  aliases: string[];
  description: string;
  category: ExerciseCategory;
  forceType: ForceType;
  mechanic: Mechanic;
  difficulty: Difficulty;
  bodyPart: string;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  goals: string[];
  tags: string[];
  isUnilateral: boolean;
  isBodyweight: boolean;
  instructions: string[];
  tips: string[];
  met: number | null;
  variationGroup: string | null;
  images: ExerciseImages | null;
  isCustom: boolean;
}

export interface CustomExerciseRecord extends Omit<Exercise, "isCustom"> {
  isCustom: true;
  createdAt: string;
  updatedAt: string;
}

export interface RoutineRecord {
  id: string;
  name: string;
  description: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface RoutineExerciseRecord {
  id: string;
  routineId: string;
  exerciseId: string;
  orderIndex: number;
  targetSets: number;
  repRangeMin: number;
  repRangeMax: number;
  targetRir: number | null;
  weightIncrement: number;
  restSeconds: number;
  notes: string;
}

export interface WorkoutRecord {
  id: string;
  routineId: string | null;
  name: string;
  status: WorkoutStatus;
  startedAt: string;
  completedAt: string | null;
  durationSeconds: number | null;
  unit: WeightUnit;
  notes: string;
}

export interface WorkoutExerciseRecord {
  id: string;
  workoutId: string;
  exerciseId: string;
  exerciseNameSnapshot: string;
  orderIndex: number;
  targetSets: number | null;
  repRangeMin: number | null;
  repRangeMax: number | null;
  targetRir: number | null;
  weightIncrement: number | null;
  restSeconds: number | null;
  notes: string;
}

export interface WorkoutSetRecord {
  id: string;
  workoutId: string;
  workoutExerciseId: string;
  exerciseId: string;
  setNumber: number;
  weight: number | null;
  reps: number | null;
  rir: number | null;
  durationSeconds: number | null;
  setType: SetType;
  completed: boolean;
  timestamp: string;
  notes: string;
}

export interface ProgressionRecommendationRecord {
  id: string;
  exerciseId: string;
  workoutId: string | null;
  createdAt: string;
  action: "increase" | "maintain" | "reduce" | "hold";
  recommendedWeight: number | null;
  recommendedRepMin: number | null;
  recommendedRepMax: number | null;
  recommendedDurationSeconds?: number | null;
  strategy?: string;
  engineVersion?: string;
  confidence: string;
  reasoning: string;
  inputsJson: string;
  overridden: boolean;
  overrideWeight?: number | null;
  overrideNote: string | null;
}

export interface UserSettingsRecord {
  id: "default";
  weightUnit: WeightUnit;
  exerciseUnits?: Record<string, WeightUnit>;
  defaultRestSeconds: number;
  restSoundEnabled?: boolean;
  restVibrationEnabled?: boolean;
  restNotificationsEnabled?: boolean;
  defaultWeightIncrementKg: number;
  theme: ThemeMode;
  showExerciseImages: boolean;
  updatedAt: string;
}
