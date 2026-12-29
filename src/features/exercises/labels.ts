export function formatTaxonomyLabel(value: string | null | undefined): string {
  if (!value) return "Bodyweight";
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export const SET_TYPE_LABELS = {
  warmup: "Warm-up",
  working: "Working",
  dropset: "Drop",
  failure: "Failure",
} as const;

export const SET_TYPE_SHORT = {
  warmup: "W",
  working: "",
  dropset: "D",
  failure: "F",
} as const;

export const CATEGORY_OPTIONS = [
  { value: "strength", label: "Strength" },
  { value: "olympic", label: "Olympic" },
  { value: "plyometrics", label: "Plyometrics" },
  { value: "cardio", label: "Cardio" },
  { value: "stretching", label: "Stretching" },
] as const;

export const DIFFICULTY_OPTIONS = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
] as const;

export const BODY_PART_OPTIONS = [
  "chest",
  "back",
  "shoulders",
  "upper_arms",
  "lower_arms",
  "upper_legs",
  "lower_legs",
  "core",
  "full_body",
] as const;
