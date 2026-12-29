import { z } from "zod";

export const BACKUP_SCHEMA_VERSION = 1;
export const BACKUP_APP_ID = "overload-coach";

export const exerciseCategorySchema = z.enum([
  "strength",
  "stretching",
  "cardio",
  "plyometrics",
  "olympic",
]);

export const forceTypeSchema = z.enum(["push", "pull", "static", "dynamic"]);
export const mechanicSchema = z.enum(["compound", "isolation"]);
export const difficultySchema = z.enum(["beginner", "intermediate", "advanced"]);
export const weightUnitSchema = z.enum(["kg", "lb"]);
export const setTypeSchema = z.enum(["warmup", "working", "dropset", "failure"]);
export const workoutStatusSchema = z.enum(["in_progress", "completed"]);
export const themeModeSchema = z.enum(["system", "light", "dark"]);

export const exerciseImagesSchema = z
  .object({
    main: z.string().nullable(),
    start: z.string().nullable(),
    peak: z.string().nullable(),
  })
  .nullable();

export const customExerciseSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  aliases: z.array(z.string()).default([]),
  description: z.string().default(""),
  category: exerciseCategorySchema,
  forceType: forceTypeSchema,
  mechanic: mechanicSchema,
  difficulty: difficultySchema,
  bodyPart: z.string().min(1),
  equipment: z.string().nullable(),
  primaryMuscles: z.array(z.string()).default([]),
  secondaryMuscles: z.array(z.string()).default([]),
  goals: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  isUnilateral: z.boolean().default(false),
  isBodyweight: z.boolean().default(false),
  instructions: z.array(z.string()).default([]),
  tips: z.array(z.string()).default([]),
  met: z.number().nullable().default(null),
  variationGroup: z.string().nullable().default(null),
  images: exerciseImagesSchema.default(null),
  isCustom: z.literal(true),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const routineSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  description: z.string().default(""),
  tags: z.array(z.string()).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const routineExerciseSchema = z.object({
  id: z.string().min(1),
  routineId: z.string().min(1),
  exerciseId: z.string().min(1),
  orderIndex: z.number().int().min(0),
  targetSets: z.number().int().min(1).max(30),
  repRangeMin: z.number().int().min(1).max(200),
  repRangeMax: z.number().int().min(1).max(200),
  targetRir: z.number().min(0).max(10).nullable(),
  weightIncrement: z.number().positive().max(100),
  restSeconds: z.number().int().min(0).max(1200),
  notes: z.string().default(""),
});

export const workoutSchema = z.object({
  id: z.string().min(1),
  routineId: z.string().nullable(),
  name: z.string().min(1).max(120),
  status: workoutStatusSchema,
  startedAt: z.string(),
  completedAt: z.string().nullable(),
  durationSeconds: z.number().nonnegative().nullable(),
  unit: weightUnitSchema,
  notes: z.string().default(""),
});

export const workoutExerciseSchema = z.object({
  id: z.string().min(1),
  workoutId: z.string().min(1),
  exerciseId: z.string().min(1),
  exerciseNameSnapshot: z.string().min(1),
  orderIndex: z.number().int().min(0),
  targetSets: z.number().int().min(1).nullable(),
  repRangeMin: z.number().int().min(1).nullable(),
  repRangeMax: z.number().int().min(1).nullable(),
  targetRir: z.number().min(0).max(10).nullable(),
  weightIncrement: z.number().positive().nullable(),
  restSeconds: z.number().int().min(0).nullable(),
  notes: z.string().default(""),
});

export const workoutSetSchema = z.object({
  id: z.string().min(1),
  workoutId: z.string().min(1),
  workoutExerciseId: z.string().min(1),
  exerciseId: z.string().min(1),
  setNumber: z.number().int().min(1),
  weight: z.number().nonnegative().nullable(),
  reps: z.number().int().nonnegative().nullable(),
  rir: z.number().min(0).max(10).nullable(),
  durationSeconds: z.number().nonnegative().nullable(),
  setType: setTypeSchema,
  completed: z.boolean(),
  timestamp: z.string(),
  notes: z.string().default(""),
});

export const progressionRecommendationSchema = z.object({
  id: z.string().min(1),
  exerciseId: z.string().min(1),
  workoutId: z.string().nullable(),
  createdAt: z.string(),
  action: z.enum(["increase", "maintain", "reduce", "hold"]),
  recommendedWeight: z.number().nonnegative().nullable(),
  recommendedRepMin: z.number().int().min(1).nullable(),
  recommendedRepMax: z.number().int().min(1).nullable(),
  recommendedDurationSeconds: z.number().nonnegative().nullable().optional(),
  strategy: z.string().optional(),
  engineVersion: z.string().optional(),
  confidence: z.string(),
  reasoning: z.string(),
  inputsJson: z.string(),
  overridden: z.boolean(),
  overrideWeight: z.number().nonnegative().nullable().optional(),
  overrideNote: z.string().nullable(),
});

export const userSettingsSchema = z.object({
  id: z.literal("default"),
  weightUnit: weightUnitSchema,
  exerciseUnits: z.record(z.string(), weightUnitSchema).optional(),
  defaultRestSeconds: z.number().int().min(0).max(1200),
  restSoundEnabled: z.boolean().optional(),
  restVibrationEnabled: z.boolean().optional(),
  restNotificationsEnabled: z.boolean().optional(),
  defaultWeightIncrementKg: z.number().positive().max(50),
  theme: themeModeSchema,
  showExerciseImages: z.boolean(),
  updatedAt: z.string(),
});

export const backupPayloadSchema = z.object({
  app: z.literal(BACKUP_APP_ID),
  backupVersion: z.literal(BACKUP_SCHEMA_VERSION),
  exportedAt: z.string(),
  catalogueVersion: z.string(),
  data: z.object({
    customExercises: z.array(customExerciseSchema).default([]),
    routines: z.array(routineSchema).default([]),
    routineExercises: z.array(routineExerciseSchema).default([]),
    workouts: z.array(workoutSchema).default([]),
    workoutExercises: z.array(workoutExerciseSchema).default([]),
    workoutSets: z.array(workoutSetSchema).default([]),
    progressionRecommendations: z.array(progressionRecommendationSchema).default([]),
    userSettings: userSettingsSchema.nullable().default(null),
  }),
});

export type BackupPayload = z.infer<typeof backupPayloadSchema>;
