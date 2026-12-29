import { REPDB_EXERCISES } from "@/data/exercise-catalogue";
import type { CustomExerciseRecord, Exercise, ExerciseCategory } from "@/db/schema";

export interface ExerciseFilterOptions {
  query?: string;
  muscle?: string;
  equipment?: string;
  category?: ExerciseCategory | "all";
  source?: "all" | "builtin" | "custom";
}

export function mergeExercises(
  customExercises: CustomExerciseRecord[]
): Exercise[] {
  const customMapped: Exercise[] = customExercises.map((c) => ({
    ...c,
    isCustom: true,
  }));
  return [...customMapped, ...REPDB_EXERCISES];
}

export function buildExerciseMap(exercises: Exercise[]): Map<string, Exercise> {
  const map = new Map<string, Exercise>();
  for (const ex of exercises) {
    map.set(ex.id, ex);
  }
  return map;
}

export function filterExercises(
  exercises: Exercise[],
  options: ExerciseFilterOptions
): Exercise[] {
  const q = (options.query ?? "").trim().toLowerCase();
  const muscle = options.muscle && options.muscle !== "all" ? options.muscle : null;
  const equipment =
    options.equipment && options.equipment !== "all" ? options.equipment : null;
  const category =
    options.category && options.category !== "all" ? options.category : null;
  const source = options.source ?? "all";

  return exercises.filter((ex) => {
    if (source === "builtin" && ex.isCustom) return false;
    if (source === "custom" && !ex.isCustom) return false;
    if (category && ex.category !== category) return false;
    if (equipment) {
      if (equipment === "__bodyweight__") {
        if (ex.equipment !== null && !ex.isBodyweight) return false;
      } else if (ex.equipment !== equipment) {
        return false;
      }
    }
    if (muscle) {
      const hasMuscle =
        ex.primaryMuscles.includes(muscle) ||
        ex.secondaryMuscles.includes(muscle) ||
        ex.bodyPart === muscle;
      if (!hasMuscle) return false;
    }
    if (q) {
      const haystack = [
        ex.name,
        ...ex.aliases,
        ex.bodyPart.replace(/_/g, " "),
        ex.equipment ? ex.equipment.replace(/_/g, " ") : "bodyweight",
        ...ex.primaryMuscles.map((m) => m.replace(/_/g, " ")),
        ...ex.secondaryMuscles.map((m) => m.replace(/_/g, " ")),
        ...ex.tags,
      ]
        .join(" ")
        .toLowerCase();
      if (!q.split(/\s+/).every((token) => haystack.includes(token))) {
        return false;
      }
    }
    return true;
  });
}

export function getAvailableMuscles(exercises: Exercise[]): string[] {
  const set = new Set<string>();
  for (const ex of exercises) {
    for (const m of ex.primaryMuscles) set.add(m);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

export function getAvailableEquipment(exercises: Exercise[]): string[] {
  const set = new Set<string>();
  for (const ex of exercises) {
    if (ex.equipment) set.add(ex.equipment);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}
