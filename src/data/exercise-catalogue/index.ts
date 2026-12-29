import rawCatalogue from "./repdb-exercises.json";
import type { Exercise, ExerciseCategory, ForceType, Mechanic, Difficulty } from "@/db/schema";

interface RawRepDbExercise {
  id: string;
  name: string;
  aliases: string[];
  description: string;
  category: string;
  forceType: string;
  mechanic: string;
  difficulty: string;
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
  images: {
    main: string | null;
    start: string | null;
    peak: string | null;
  } | null;
}

export const CATALOGUE_META = {
  source: rawCatalogue.source,
  homepage: rawCatalogue.homepage,
  license: rawCatalogue.license,
  schemaVersion: rawCatalogue.schemaVersion,
  catalogueVersion: rawCatalogue.catalogueVersion,
  attribution: rawCatalogue.attribution,
  count: rawCatalogue.count,
  imageBaseUrl: "https://huggingface.co/datasets/RepDB/exercise-dataset/resolve/main/",
} as const;

export const REPDB_EXERCISES: readonly Exercise[] = (
  rawCatalogue.exercises as RawRepDbExercise[]
).map((item) => ({
  ...item,
  category: item.category as ExerciseCategory,
  forceType: item.forceType as ForceType,
  mechanic: item.mechanic as Mechanic,
  difficulty: item.difficulty as Difficulty,
  isCustom: false,
}));

export function getRepDbImageUrl(relativePath: string | null | undefined): string | null {
  if (!relativePath) return null;
  return `${CATALOGUE_META.imageBaseUrl}${relativePath}`;
}
