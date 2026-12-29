import type { ExerciseCategory, ForceType, SetType, WeightUnit } from "@/db/schema";

export const PROGRESSION_ENGINE_VERSION = "1.0.0";

export type ProgressionStrategy =
  | "double_progression_barbell"
  | "double_progression_dumbbell"
  | "double_progression_machine"
  | "bodyweight_reps"
  | "unilateral_double_progression"
  | "static_hold"
  | "cardio_duration";

export type ProgressionAction = "increase" | "maintain" | "reduce" | "hold";

export type ConfidenceLevel = "high" | "medium" | "low" | "insufficient_data";

export type PerformanceTrend =
  | "improving"
  | "stable"
  | "regressing"
  | "insufficient_data";

export interface ExerciseConfig {
  exerciseId: string;
  name: string;
  category: ExerciseCategory;
  forceType: ForceType;
  equipment: string | null;
  isUnilateral: boolean;
  isBodyweight: boolean;
  unit: WeightUnit;
  targetSets: number;
  repRangeMin: number;
  repRangeMax: number;
  targetRir: number | null;
  /** Exercise-specific increment in `unit`. If null, a strategy default is used. */
  weightIncrement: number | null;
  /** Optional target duration (seconds) for static holds or cardio sessions. */
  targetDurationSeconds?: number | null;
}

export interface SessionSetInput {
  weight: number | null;
  reps: number | null;
  rir: number | null;
  durationSeconds: number | null;
  setType: SetType;
  completed: boolean;
}

export interface HistoricalSessionInput {
  workoutId: string;
  completedAt: string; // ISO timestamp
  unit: WeightUnit;
  sets: SessionSetInput[];
}

export interface ProgressionInput {
  config: ExerciseConfig;
  /** Completed sessions in any order; engine sorts chronologically. */
  sessions: HistoricalSessionInput[];
}

export interface EvidenceSummary {
  sessionsAnalyzed: number;
  unitMismatchSkipped: number;
  currentWorkingWeight: number | null;
  lastRepsPerSet: number[];
  lastDurationsPerSet: number[];
  lastAverageRir: number | null;
  rirCoverageRatio: number;
  consecutivePoorSessions: number;
  consecutiveTopRangeSessions: number;
  totalVolumeTrendPct: number | null;
  incrementUsed: number | null;
  plateauDetected: boolean;
  plateauSessions: number;
  dataWarnings: string[];
}

export interface ProgressionResult {
  engineVersion: string;
  exerciseId: string;
  strategy: ProgressionStrategy;
  action: ProgressionAction;
  recommendedWeight: number | null;
  recommendedRepMin: number | null;
  recommendedRepMax: number | null;
  recommendedTargetRir: number | null;
  recommendedDurationSeconds: number | null;
  unit: WeightUnit;
  confidence: ConfidenceLevel;
  trend: PerformanceTrend;
  reasoning: string;
  details: string[];
  evidence: EvidenceSummary;
}
