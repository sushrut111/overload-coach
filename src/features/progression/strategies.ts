import type { ExerciseConfig, ProgressionStrategy } from "./types";

const FREE_WEIGHT_BARS = new Set(["barbell", "ez_bar", "trap_bar"]);
const DUMBBELL_LIKE = new Set(["dumbbell", "kettlebell", "sandbag"]);

const MACHINE_HINT_RE =
  /machine|cable|press|pulldown|pec_deck|leg_curl|leg_extension|hack_squat|smith/i;

export function resolveProgressionStrategy(
  config: ExerciseConfig
): ProgressionStrategy {
  if (config.category === "cardio") {
    return "cardio_duration";
  }

  if (config.forceType === "static" || config.category === "stretching") {
    return "static_hold";
  }

  if (config.isBodyweight && !config.equipment) {
    return "bodyweight_reps";
  }

  if (config.isBodyweight && config.equipment === "pull_up_bar") {
    return "bodyweight_reps";
  }

  if (config.isUnilateral) {
    return "unilateral_double_progression";
  }

  const eq = config.equipment ?? "";
  if (FREE_WEIGHT_BARS.has(eq)) {
    return "double_progression_barbell";
  }
  if (DUMBBELL_LIKE.has(eq)) {
    return "double_progression_dumbbell";
  }
  if (MACHINE_HINT_RE.test(eq)) {
    return "double_progression_machine";
  }

  if (config.isBodyweight) {
    return "bodyweight_reps";
  }

  return "double_progression_barbell";
}

export function getDefaultIncrement(
  strategy: ProgressionStrategy,
  unit: "kg" | "lb"
): number {
  if (strategy === "bodyweight_reps" || strategy === "static_hold" || strategy === "cardio_duration") {
    return 0;
  }
  if (unit === "lb") {
    if (strategy === "double_progression_machine") return 5;
    return 5;
  }
  // kg defaults
  switch (strategy) {
    case "double_progression_dumbbell":
    case "unilateral_double_progression":
      return 2;
    case "double_progression_machine":
      return 2.5;
    case "double_progression_barbell":
    default:
      return 2.5;
  }
}

export function roundToIncrement(value: number, increment: number): number {
  if (increment <= 0) return Math.round(value * 100) / 100;
  const rounded = Math.round(value / increment) * increment;
  return Math.round(rounded * 100) / 100;
}

export function getStrategyLabel(strategy: ProgressionStrategy): string {
  switch (strategy) {
    case "double_progression_barbell":
      return "Barbell double progression";
    case "double_progression_dumbbell":
      return "Dumbbell double progression";
    case "double_progression_machine":
      return "Machine / cable double progression";
    case "unilateral_double_progression":
      return "Unilateral double progression";
    case "bodyweight_reps":
      return "Bodyweight rep progression";
    case "static_hold":
      return "Static hold duration progression";
    case "cardio_duration":
      return "Cardio duration progression";
  }
}
