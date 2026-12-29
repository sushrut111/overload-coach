import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/db/database";
import {
  DEFAULT_SETTINGS,
  getActiveWorkout,
  getUserSettings,
  listAllRecommendations,
  listCompletedWorkouts,
  listCustomExercises,
  listRoutinesWithExercises,
} from "@/db/repositories";
import { buildExerciseMap, mergeExercises } from "@/features/exercises/catalogue";

export function useSettings() {
  const settings = useLiveQuery(() => getUserSettings(db), [], DEFAULT_SETTINGS);
  return settings ?? DEFAULT_SETTINGS;
}

export function useExerciseCatalogue() {
  const customExercises = useLiveQuery(() => listCustomExercises(db), [], []);
  const exercises = React.useMemo(
    () => mergeExercises(customExercises),
    [customExercises]
  );
  const exerciseMap = React.useMemo(
    () => buildExerciseMap(exercises),
    [exercises]
  );
  return { exercises, customExercises, exerciseMap };
}

export function useRoutines() {
  return useLiveQuery(() => listRoutinesWithExercises(db), [], []);
}

export function useActiveWorkout() {
  return useLiveQuery(() => getActiveWorkout(db), [], undefined);
}

export function useCompletedWorkouts() {
  return useLiveQuery(() => listCompletedWorkouts(db), [], undefined);
}

export function useRecommendations() {
  return useLiveQuery(() => listAllRecommendations(db), [], []);
}
