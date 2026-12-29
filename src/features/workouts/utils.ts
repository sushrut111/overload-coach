import type { WorkoutDetail } from "@/db/repositories/workouts";
import type { WorkoutSetRecord } from "@/db/schema";

export function computeSetVolume(set: WorkoutSetRecord): number {
  if (!set.completed || set.setType === "warmup") return 0;
  if (set.weight === null || set.reps === null) return 0;
  return set.weight * set.reps;
}

export function computeWorkoutStats(detail: WorkoutDetail): {
  completedSets: number;
  workingSets: number;
  totalVolume: number;
  exerciseCount: number;
} {
  let completedSets = 0;
  let workingSets = 0;
  let totalVolume = 0;

  for (const ex of detail.exercises) {
    for (const s of ex.sets) {
      if (s.completed) {
        completedSets += 1;
        if (s.setType !== "warmup") {
          workingSets += 1;
          totalVolume += computeSetVolume(s);
        }
      }
    }
  }

  return {
    completedSets,
    workingSets,
    totalVolume: Math.round(totalVolume * 100) / 100,
    exerciseCount: detail.exercises.length,
  };
}

export function formatSetSummary(set: WorkoutSetRecord, unit: string): string {
  const w = set.weight !== null ? `${set.weight} ${unit}` : "BW";
  const r = set.reps !== null ? `${set.reps}` : "—";
  const rir = set.rir !== null ? ` @${set.rir}RIR` : "";
  return `${w} × ${r}${rir}`;
}
