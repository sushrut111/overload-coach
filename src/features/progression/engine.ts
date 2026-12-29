import type {
  ConfidenceLevel,
  HistoricalSessionInput,
  PerformanceTrend,
  ProgressionInput,
  ProgressionResult,
  ProgressionStrategy,
  SessionSetInput,
} from "./types";
import { PROGRESSION_ENGINE_VERSION } from "./types";
import {
  getDefaultIncrement,
  resolveProgressionStrategy,
  roundToIncrement,
} from "./strategies";

const MAX_SESSIONS_LOOKBACK = 8;

interface NormalizedSession {
  workoutId: string;
  completedAt: string;
  timestampMs: number;
  workingSets: SessionSetInput[];
  primaryWeight: number | null;
  reps: number[];
  durations: number[];
  avgReps: number | null;
  avgRir: number | null;
  totalVolume: number;
  bestE1rm: number | null;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function fmtNum(value: number): string {
  return Number.isInteger(value) ? String(value) : round1(value).toString();
}

function computePrimaryWeight(sets: SessionSetInput[]): number | null {
  const weights = sets
    .map((s) => s.weight)
    .filter((w): w is number => w !== null && Number.isFinite(w) && w >= 0);
  if (weights.length === 0) return null;

  // Use the mode (most common working weight), breaking ties with the highest weight.
  const counts = new Map<number, number>();
  for (const w of weights) {
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  let bestWeight = weights[0];
  let bestCount = -1;
  for (const [w, count] of counts.entries()) {
    if (count > bestCount || (count === bestCount && w > bestWeight)) {
      bestWeight = w;
      bestCount = count;
    }
  }
  return bestWeight;
}

function computeSessionE1rm(sets: SessionSetInput[]): number | null {
  let best: number | null = null;
  for (const s of sets) {
    if (s.weight === null || s.reps === null || s.reps <= 0 || s.reps > 15) continue;
    const e1rm = s.reps === 1 ? s.weight : s.weight * (1 + s.reps / 30);
    if (best === null || e1rm > best) best = e1rm;
  }
  return best;
}

function normalizeSessions(
  sessions: HistoricalSessionInput[],
  targetUnit: "kg" | "lb"
): { normalized: NormalizedSession[]; unitMismatchSkipped: number; warnings: string[] } {
  const warnings: string[] = [];
  let unitMismatchSkipped = 0;

  const sorted = [...sessions].sort(
    (a, b) => new Date(a.completedAt).getTime() - new Date(b.completedAt).getTime()
  );

  const normalized: NormalizedSession[] = [];
  for (const s of sorted) {
    if (s.unit !== targetUnit) {
      unitMismatchSkipped += 1;
      continue;
    }
    const workingSets = s.sets.filter(
      (set) => set.completed && set.setType !== "warmup"
    );
    if (workingSets.length === 0) continue;

    const reps = workingSets
      .map((set) => set.reps)
      .filter((r): r is number => r !== null && Number.isFinite(r) && r >= 0);
    const durations = workingSets
      .map((set) => set.durationSeconds)
      .filter((d): d is number => d !== null && Number.isFinite(d) && d > 0);
    const rirs = workingSets
      .map((set) => set.rir)
      .filter((r): r is number => r !== null && Number.isFinite(r) && r >= 0);

    const totalVolume = workingSets.reduce((acc, set) => {
      if (set.weight !== null && set.reps !== null) {
        return acc + set.weight * set.reps;
      }
      return acc;
    }, 0);

    normalized.push({
      workoutId: s.workoutId,
      completedAt: s.completedAt,
      timestampMs: new Date(s.completedAt).getTime(),
      workingSets,
      primaryWeight: computePrimaryWeight(workingSets),
      reps,
      durations,
      avgReps: mean(reps),
      avgRir: mean(rirs),
      totalVolume,
      bestE1rm: computeSessionE1rm(workingSets),
    });
  }

  if (unitMismatchSkipped > 0) {
    warnings.push(
      `Skipped ${unitMismatchSkipped} session${unitMismatchSkipped === 1 ? "" : "s"} logged in a different unit than ${targetUnit}.`
    );
  }

  const trimmed = normalized.slice(-MAX_SESSIONS_LOOKBACK);
  return { normalized: trimmed, unitMismatchSkipped, warnings };
}

function computeTrend(sessions: NormalizedSession[]): {
  trend: PerformanceTrend;
  volumeTrendPct: number | null;
} {
  if (sessions.length < 2) {
    return { trend: "insufficient_data", volumeTrendPct: null };
  }

  const first = sessions[0];
  const last = sessions[sessions.length - 1];

  // Prefer e1RM when available and meaningful; fall back to average reps or volume.
  if (first.bestE1rm !== null && last.bestE1rm !== null && first.bestE1rm > 0) {
    const pct = ((last.bestE1rm - first.bestE1rm) / first.bestE1rm) * 100;
    const volPct =
      first.totalVolume > 0
        ? round1(((last.totalVolume - first.totalVolume) / first.totalVolume) * 100)
        : null;
    if (pct >= 2) return { trend: "improving", volumeTrendPct: volPct };
    if (pct <= -3) return { trend: "regressing", volumeTrendPct: volPct };
    return { trend: "stable", volumeTrendPct: volPct };
  }

  if (first.avgReps !== null && last.avgReps !== null && first.avgReps > 0) {
    const pct = ((last.avgReps - first.avgReps) / first.avgReps) * 100;
    if (pct >= 5) return { trend: "improving", volumeTrendPct: null };
    if (pct <= -8) return { trend: "regressing", volumeTrendPct: null };
    return { trend: "stable", volumeTrendPct: null };
  }

  return { trend: "stable", volumeTrendPct: null };
}

function detectPlateau(
  sessions: NormalizedSession[],
  metric: "weight_reps" | "reps" | "duration"
): { plateau: boolean; count: number } {
  if (sessions.length < 3) return { plateau: false, count: 0 };

  if (metric === "weight_reps") {
    const latestWeight = sessions[sessions.length - 1].primaryWeight;
    if (latestWeight === null || latestWeight < 0) {
      return { plateau: false, count: 0 };
    }
    const streak: NormalizedSession[] = [];
    for (let i = sessions.length - 1; i >= 0 && streak.length < 4; i--) {
      const w = sessions[i].primaryWeight;
      if (w !== null && Math.abs(w - latestWeight) < 0.01) {
        streak.unshift(sessions[i]);
      } else {
        break;
      }
    }
    if (streak.length < 3) return { plateau: false, count: 0 };

    const firstRep = streak[0].reps.reduce((a, b) => a + b, 0);
    const lastRep = streak[streak.length - 1].reps.reduce((a, b) => a + b, 0);
    const e1rms = streak.map((s) => s.bestE1rm ?? 0);
    const maxE1rm = Math.max(...e1rms);
    const minE1rm = Math.min(...e1rms);
    const flatE1rm = maxE1rm > 0 ? (maxE1rm - minE1rm) / maxE1rm < 0.025 : true;

    if (lastRep <= firstRep && flatE1rm) {
      return { plateau: true, count: streak.length };
    }
    return { plateau: false, count: 0 };
  }

  const recent = sessions.slice(-4);
  if (metric === "reps") {
    const totals = recent.map((s) => s.reps.reduce((a, b) => a + b, 0));
    if (totals[totals.length - 1] <= totals[0]) {
      return { plateau: true, count: recent.length };
    }
    return { plateau: false, count: 0 };
  }

  const durs = recent.map((s) => s.durations.reduce((a, b) => a + b, 0));
  if (durs.length >= 3 && durs[durs.length - 1] <= durs[0]) {
    return { plateau: true, count: recent.length };
  }
  return { plateau: false, count: 0 };
}

function deriveConfidence(
  sessionsCount: number,
  rirCoverageRatio: number,
  warningsCount: number
): ConfidenceLevel {
  if (sessionsCount === 0) return "insufficient_data";
  if (sessionsCount === 1) return "low";
  if (sessionsCount >= 3 && rirCoverageRatio >= 0.5 && warningsCount === 0) {
    return "high";
  }
  if (sessionsCount >= 2 && warningsCount <= 1) {
    return "medium";
  }
  return "low";
}

function computeRirCoverage(sessions: NormalizedSession[]): number {
  let totalSets = 0;
  let setsWithRir = 0;
  for (const s of sessions) {
    for (const set of s.workingSets) {
      totalSets += 1;
      if (set.rir !== null) setsWithRir += 1;
    }
  }
  if (totalSets === 0) return 0;
  return Math.round((setsWithRir / totalSets) * 100) / 100;
}

function buildInsufficientResult(
  input: ProgressionInput,
  strategy: ProgressionStrategy,
  unitMismatchSkipped: number,
  warnings: string[]
): ProgressionResult {
  const { config } = input;
  const inc =
    config.weightIncrement && config.weightIncrement > 0
      ? config.weightIncrement
      : getDefaultIncrement(strategy, config.unit);

  return {
    engineVersion: PROGRESSION_ENGINE_VERSION,
    exerciseId: config.exerciseId,
    strategy,
    action: "hold",
    recommendedWeight: null,
    recommendedRepMin:
      strategy === "static_hold" || strategy === "cardio_duration"
        ? null
        : config.repRangeMin,
    recommendedRepMax:
      strategy === "static_hold" || strategy === "cardio_duration"
        ? null
        : config.repRangeMax,
    recommendedTargetRir: config.targetRir,
    recommendedDurationSeconds:
      strategy === "static_hold" || strategy === "cardio_duration"
        ? config.targetDurationSeconds ?? (strategy === "static_hold" ? 30 : 1200)
        : null,
    unit: config.unit,
    confidence: "insufficient_data",
    trend: "insufficient_data",
    reasoning:
      "Log at least one completed session with working sets before the engine can recommend a load or rep target.",
    details: [
      ...warnings,
      config.targetRir !== null
        ? `Pick a manageable starting weight where you finish each working set with about ${config.targetRir} reps in reserve (RIR).`
        : "Pick a manageable starting weight that leaves 2–3 reps in reserve (RIR).",
      "Once you log 2+ sessions, double progression will tell you when to stay at the same weight, increase by one step, or dial back.",
    ],
    evidence: {
      sessionsAnalyzed: 0,
      unitMismatchSkipped,
      currentWorkingWeight: null,
      lastRepsPerSet: [],
      lastDurationsPerSet: [],
      lastAverageRir: null,
      rirCoverageRatio: 0,
      consecutivePoorSessions: 0,
      consecutiveTopRangeSessions: 0,
      totalVolumeTrendPct: null,
      incrementUsed: inc > 0 ? inc : null,
      plateauDetected: false,
      plateauSessions: 0,
      dataWarnings: warnings,
    },
  };
}

function evaluateDurationStrategy(
  input: ProgressionInput,
  strategy: "static_hold" | "cardio_duration",
  sessions: NormalizedSession[],
  unitMismatchSkipped: number,
  warnings: string[]
): ProgressionResult {
  const { config } = input;
  const last = sessions[sessions.length - 1];
  const lastDur = mean(last.durations);
  const { trend } = computeTrend(sessions);
  const rirCoverageRatio = computeRirCoverage(sessions);
  const plateauInfo = detectPlateau(sessions, "duration");
  const details: string[] = [...warnings];

  const baseStep = strategy === "static_hold" ? 5 : 180; // +5s hold or +3min cardio
  const fallbackTarget =
    config.targetDurationSeconds ?? (strategy === "static_hold" ? 30 : 1200);

  if (lastDur === null) {
    warnings.push("No duration seconds were recorded on completed sets.");
    return {
      engineVersion: PROGRESSION_ENGINE_VERSION,
      exerciseId: config.exerciseId,
      strategy,
      action: "hold",
      recommendedWeight: null,
      recommendedRepMin: null,
      recommendedRepMax: null,
      recommendedTargetRir: config.targetRir,
      recommendedDurationSeconds: fallbackTarget,
      unit: config.unit,
      confidence: "low",
      trend: "insufficient_data",
      reasoning:
        strategy === "static_hold"
          ? "Log hold duration in seconds to get time-based progression recommendations."
          : "Log cardio duration in seconds/minutes to track progression.",
      details: [...warnings],
      evidence: {
        sessionsAnalyzed: sessions.length,
        unitMismatchSkipped,
        currentWorkingWeight: null,
        lastRepsPerSet: last.reps,
        lastDurationsPerSet: [],
        lastAverageRir: last.avgRir !== null ? round1(last.avgRir) : null,
        rirCoverageRatio,
        consecutivePoorSessions: 0,
        consecutiveTopRangeSessions: 0,
        totalVolumeTrendPct: null,
        incrementUsed: null,
        plateauDetected: false,
        plateauSessions: 0,
        dataWarnings: warnings,
      },
    };
  }

  const roundedDur = Math.round(lastDur);
  let action: ProgressionResult["action"] = "maintain";
  let nextDuration = roundedDur;
  let reasoning: string;

  if (sessions.length >= 2) {
    const prevDur = mean(sessions[sessions.length - 2].durations);
    const targetHit =
      config.targetDurationSeconds !== undefined && config.targetDurationSeconds !== null
        ? roundedDur >= config.targetDurationSeconds
        : prevDur !== null && roundedDur >= prevDur;

    if (targetHit && (last.avgRir === null || last.avgRir >= 1)) {
      action = "increase";
      nextDuration = roundedDur + baseStep;
      reasoning =
        strategy === "static_hold"
          ? `Held ~${roundedDur}s across recent sessions. Try increasing hold duration by ${baseStep}s to ${nextDuration}s.`
          : `Maintained ~${Math.round(roundedDur / 60)} min across recent sessions. Try adding ${Math.round(baseStep / 60)} min next session.`;
    } else {
      reasoning =
        strategy === "static_hold"
          ? `Last average hold was ${roundedDur}s. Consolidate this duration with clean form before adding time.`
          : `Last session averaged ${Math.round(roundedDur / 60)} min. Repeat this target to build consistency.`;
    }
  } else {
    reasoning =
      strategy === "static_hold"
        ? `Only 1 session logged (~${roundedDur}s hold). Repeat once to confirm before adding time.`
        : `Only 1 cardio session logged (~${Math.round(roundedDur / 60)} min). Log another session to establish a baseline.`;
  }

  return {
    engineVersion: PROGRESSION_ENGINE_VERSION,
    exerciseId: config.exerciseId,
    strategy,
    action,
    recommendedWeight: null,
    recommendedRepMin: null,
    recommendedRepMax: null,
    recommendedTargetRir: config.targetRir,
    recommendedDurationSeconds: nextDuration,
    unit: config.unit,
    confidence: deriveConfidence(sessions.length, rirCoverageRatio, warnings.length),
    trend,
    reasoning,
    details,
    evidence: {
      sessionsAnalyzed: sessions.length,
      unitMismatchSkipped,
      currentWorkingWeight: null,
      lastRepsPerSet: last.reps,
      lastDurationsPerSet: last.durations,
      lastAverageRir: last.avgRir !== null ? round1(last.avgRir) : null,
      rirCoverageRatio,
      consecutivePoorSessions: 0,
      consecutiveTopRangeSessions: 0,
      totalVolumeTrendPct: null,
      incrementUsed: null,
      plateauDetected: plateauInfo.plateau,
      plateauSessions: plateauInfo.count,
      dataWarnings: warnings,
    },
  };
}

function evaluateBodyweightStrategy(
  input: ProgressionInput,
  sessions: NormalizedSession[],
  unitMismatchSkipped: number,
  warnings: string[]
): ProgressionResult {
  const { config } = input;
  const last = sessions[sessions.length - 1];
  const { trend } = computeTrend(sessions);
  const rirCoverageRatio = computeRirCoverage(sessions);
  const plateauInfo = detectPlateau(sessions, "reps");
  const details: string[] = [...warnings];

  const targetSets = Math.max(1, config.targetSets);
  const repMin = config.repRangeMin;
  const repMax = config.repRangeMax;
  const minRequiredRir = config.targetRir !== null ? Math.max(0, config.targetRir - 0.5) : null;

  const hasEnoughSets = last.reps.length >= targetSets;
  const allHitTop =
    hasEnoughSets && last.reps.slice(0, targetSets).every((r) => r >= repMax);
  const rirOk =
    last.avgRir === null || minRequiredRir === null || last.avgRir >= minRequiredRir;

  if (last.reps.length === 0) {
    warnings.push("No repetitions recorded on completed working sets.");
  }
  if (last.avgRir === null) {
    details.push("No RIR logged — consider recording RIR to sharpen recommendations.");
  }

  let action: ProgressionResult["action"] = "maintain";
  let nextMin = repMin;
  let nextMax = repMax;
  let reasoning: string;
  let nextWeight: number | null = last.primaryWeight;

  if (last.reps.length === 0) {
    action = "hold";
    reasoning = "No working reps were recorded in the last session.";
  } else if (allHitTop && rirOk && sessions.length >= 2) {
    action = "increase";
    if (last.primaryWeight !== null && last.primaryWeight > 0) {
      const inc =
        config.weightIncrement && config.weightIncrement > 0
          ? config.weightIncrement
          : getDefaultIncrement("double_progression_barbell", config.unit);
      nextWeight = roundToIncrement(last.primaryWeight + inc, inc);
      reasoning = `Hit ${last.reps.join(", ")} reps across ${targetSets} sets at ${fmtNum(last.primaryWeight)} ${config.unit}. Increase added load to ${fmtNum(nextWeight)} ${config.unit} and aim for ${repMin}–${repMax} reps.`;
    } else {
      nextMin = repMin + 1;
      nextMax = repMax + 2;
      reasoning = `Reached top of target range (${last.reps.join(", ")} reps) on bodyweight sets. Either add small external load (+2.5 ${config.unit}), try a harder variation, or push the rep range to ${nextMin}–${nextMax}.`;
    }
  } else if (allHitTop && !rirOk) {
    reasoning = `Hit ${last.reps.join(", ")} reps, but effort was very close to failure (avg RIR ${round1(last.avgRir ?? 0)} vs target ${config.targetRir}). Consolidate this level until you have more reps in reserve.`;
  } else if (allHitTop && sessions.length === 1) {
    reasoning = `Strong first logged session (${last.reps.join(", ")} reps). Repeat once to confirm before increasing difficulty or adding load.`;
  } else {
    const avg = last.avgReps !== null ? round1(last.avgReps) : null;
    reasoning = `Last session: ${last.reps.join(", ")} reps${avg !== null ? ` (avg ${avg})` : ""}. Keep progressing reps toward ${targetSets}×${repMax} before adding load or switching to a harder variation.`;
  }

  if (plateauInfo.plateau) {
    details.push(
      `No rep increase across the last ${plateauInfo.count} sessions — consider extra rest, a variation change, or a light deload.`
    );
  }

  return {
    engineVersion: PROGRESSION_ENGINE_VERSION,
    exerciseId: config.exerciseId,
    strategy: "bodyweight_reps",
    action,
    recommendedWeight: nextWeight,
    recommendedRepMin: nextMin,
    recommendedRepMax: nextMax,
    recommendedTargetRir: config.targetRir,
    recommendedDurationSeconds: null,
    unit: config.unit,
    confidence: deriveConfidence(sessions.length, rirCoverageRatio, warnings.length),
    trend,
    reasoning,
    details,
    evidence: {
      sessionsAnalyzed: sessions.length,
      unitMismatchSkipped,
      currentWorkingWeight: last.primaryWeight,
      lastRepsPerSet: last.reps,
      lastDurationsPerSet: last.durations,
      lastAverageRir: last.avgRir !== null ? round1(last.avgRir) : null,
      rirCoverageRatio,
      consecutivePoorSessions: 0,
      consecutiveTopRangeSessions: allHitTop ? 1 : 0,
      totalVolumeTrendPct: null,
      incrementUsed: null,
      plateauDetected: plateauInfo.plateau,
      plateauSessions: plateauInfo.count,
      dataWarnings: warnings,
    },
  };
}

/**
 * Deterministic double-progression recommendation engine.
 * Pure function: identical inputs always produce identical outputs.
 */
export function evaluateProgression(input: ProgressionInput): ProgressionResult {
  const { config } = input;
  const strategy = resolveProgressionStrategy(config);
  const { normalized, unitMismatchSkipped, warnings } = normalizeSessions(
    input.sessions,
    config.unit
  );

  if (normalized.length === 0) {
    return buildInsufficientResult(input, strategy, unitMismatchSkipped, warnings);
  }

  if (strategy === "static_hold" || strategy === "cardio_duration") {
    return evaluateDurationStrategy(
      input,
      strategy,
      normalized,
      unitMismatchSkipped,
      warnings
    );
  }

  if (strategy === "bodyweight_reps") {
    return evaluateBodyweightStrategy(
      input,
      normalized,
      unitMismatchSkipped,
      warnings
    );
  }

  const increment =
    config.weightIncrement && config.weightIncrement > 0
      ? config.weightIncrement
      : getDefaultIncrement(strategy, config.unit);

  const targetSets = Math.max(1, config.targetSets);
  const repMin = Math.max(1, config.repRangeMin);
  const repMax = Math.max(repMin, config.repRangeMax);
  const last = normalized[normalized.length - 1];
  const prev = normalized.length >= 2 ? normalized[normalized.length - 2] : null;
  const { trend, volumeTrendPct } = computeTrend(normalized);
  const rirCoverageRatio = computeRirCoverage(normalized);
  const plateauInfo = detectPlateau(normalized, "weight_reps");
  const details: string[] = [...warnings];

  const currentWeight = last.primaryWeight;
  if (currentWeight === null || last.reps.length === 0) {
    warnings.push("Latest session is missing weight or repetition values.");
    return {
      engineVersion: PROGRESSION_ENGINE_VERSION,
      exerciseId: config.exerciseId,
      strategy,
      action: "hold",
      recommendedWeight: currentWeight,
      recommendedRepMin: repMin,
      recommendedRepMax: repMax,
      recommendedTargetRir: config.targetRir,
      recommendedDurationSeconds: null,
      unit: config.unit,
      confidence: "low",
      trend,
      reasoning:
        "Latest completed session is missing weight or rep data. Log complete working sets before changing load.",
      details: [...warnings],
      evidence: {
        sessionsAnalyzed: normalized.length,
        unitMismatchSkipped,
        currentWorkingWeight: currentWeight,
        lastRepsPerSet: last.reps,
        lastDurationsPerSet: last.durations,
        lastAverageRir: last.avgRir !== null ? round1(last.avgRir) : null,
        rirCoverageRatio,
        consecutivePoorSessions: 0,
        consecutiveTopRangeSessions: 0,
        totalVolumeTrendPct: volumeTrendPct,
        incrementUsed: increment,
        plateauDetected: plateauInfo.plateau,
        plateauSessions: plateauInfo.count,
        dataWarnings: warnings,
      },
    };
  }

  const isPoorSession = (s: NormalizedSession): boolean => {
    if (s.reps.length === 0) return false;
    // Poor if average reps are below repMin, or the majority of sets fell below repMin.
    const belowCount = s.reps.filter((r) => r < repMin).length;
    const avgBelow = s.avgReps !== null && s.avgReps < repMin;
    return avgBelow || belowCount > s.reps.length / 2;
  };

  const isTopRangeSession = (s: NormalizedSession): boolean => {
    if (s.reps.length < targetSets) return false;
    return s.reps.slice(0, targetSets).every((r) => r >= repMax);
  };

  let consecutivePoorSessions = 0;
  for (let i = normalized.length - 1; i >= 0; i--) {
    if (isPoorSession(normalized[i])) consecutivePoorSessions += 1;
    else break;
  }

  let consecutiveTopRangeSessions = 0;
  for (let i = normalized.length - 1; i >= 0; i--) {
    const s = normalized[i];
    if (
      s.primaryWeight !== null &&
      Math.abs(s.primaryWeight - currentWeight) < 0.01 &&
      isTopRangeSession(s)
    ) {
      consecutiveTopRangeSessions += 1;
    } else {
      break;
    }
  }

  const minAllowedRir =
    config.targetRir !== null ? Math.max(0, config.targetRir - 0.5) : null;
  const rirOkForIncrease =
    last.avgRir === null || minAllowedRir === null || last.avgRir >= minAllowedRir;
  const rirVeryFatigued = last.avgRir !== null && last.avgRir <= 0.25 && config.targetRir !== null && config.targetRir >= 1;

  // Detect unusually large single-session rep jump (outlier protection)
  const isUnusualSingleJump = Boolean(
    prev &&
      prev.primaryWeight !== null &&
      Math.abs(prev.primaryWeight - currentWeight) < 0.01 &&
      prev.avgReps !== null &&
      last.avgReps !== null &&
      last.avgReps - prev.avgReps >= Math.max(4, (repMax - repMin) + 1)
  );

  // Strategy-specific context hints
  if (strategy === "unilateral_double_progression") {
    details.push(
      "Unilateral exercise: increase weight only when both sides reach the upper rep target."
    );
  } else if (strategy === "double_progression_dumbbell") {
    details.push(
      `Dumbbell increment set to ${fmtNum(increment)} ${config.unit}; adjust if your rack uses larger steps.`
    );
  } else if (strategy === "double_progression_machine") {
    details.push(
      `Machine / cable increment set to ${fmtNum(increment)} ${config.unit}.`
    );
  }

  if (last.avgRir === null) {
    details.push(
      "No RIR recorded in the latest session — recommendation relies on reps only."
    );
  }
  if (last.reps.length < targetSets) {
    details.push(
      `Logged ${last.reps.length} working set${last.reps.length === 1 ? "" : "s"} vs target ${targetSets}.`
    );
  }

  let action: ProgressionResult["action"] = "maintain";
  let recommendedWeight = currentWeight;
  let reasoning: string;

  const repsText = last.reps.join(", ");
  const weightText = `${fmtNum(currentWeight)} ${config.unit}`;
  const hitTop = isTopRangeSession(last);

  const rirPhrase =
    config.targetRir !== null
      ? ` while keeping ~${config.targetRir} RIR (reps in reserve)`
      : "";

  // 1. Repeated poor sessions (≥ 2 consecutive) -> reduce weight (never on a single bad session)
  if (consecutivePoorSessions >= 2) {
    const rawDrop = currentWeight * 0.075;
    const stepDrop = Math.max(increment, roundToIncrement(rawDrop, increment));
    recommendedWeight = Math.max(0, roundToIncrement(currentWeight - stepDrop, increment));
    action = recommendedWeight < currentWeight ? "reduce" : "maintain";
    reasoning =
      action === "reduce"
        ? `${consecutivePoorSessions} consecutive sessions fell below your ${repMin}–${repMax} rep target (latest: ${repsText} at ${weightText}). Drop all working sets to ${fmtNum(recommendedWeight)} ${config.unit} for the next session and rebuild clean reps toward ${repMin}–${repMax}${rirPhrase}.`
        : `Multiple sessions fell below your ${repMin}–${repMax} target reps (${repsText}). Keep the weight steady and focus on technique, rest intervals, and recovery.`;
    if (action === "reduce") {
      details.push(
        "A ~5–10% reset (rounded to your step size) clears accumulated fatigue so you can build back up past your old weight."
      );
    }
  }
  // 2. Single poor session -> maintain (no knee-jerk reduction)
  else if (consecutivePoorSessions === 1) {
    action = "maintain";
    recommendedWeight = currentWeight;
    reasoning = `Latest session (${repsText} at ${weightText}) dipped below your ${repMin}–${repMax} rep range. Keep all working sets at ${weightText} next session${rirPhrase} — the engine never drops load from a single off day.`;
    details.push(
      "Sleep, stress, nutrition, or a harder session earlier in the week can cause a one-off dip. Only 2+ consecutive poor sessions trigger a weight reduction."
    );
  }
  // 3. Hit top of range across all prescribed sets
  else if (hitTop) {
    const nextUp = fmtNum(roundToIncrement(currentWeight + increment, increment));
    if (normalized.length === 1) {
      action = "maintain";
      recommendedWeight = currentWeight;
      reasoning = `Great first session: you hit ${repsText} reps at ${weightText}. Repeat all ${targetSets} working sets at ${weightText}${rirPhrase} once more to confirm this weight before stepping up to ${nextUp} ${config.unit}.`;
      details.push(
        "One logged session isn't enough evidence on its own — a second confirming session prevents premature jumps."
      );
    } else if (isUnusualSingleJump) {
      action = "maintain";
      recommendedWeight = currentWeight;
      reasoning = `Big single-session jump to ${repsText} reps at ${weightText} (previous avg was ${round1(prev?.avgReps ?? 0)} reps). Repeat ${weightText}${rirPhrase} once to confirm consistency before adding your +${fmtNum(increment)} ${config.unit} progression step (to ${nextUp} ${config.unit}).`;
    } else if (!rirOkForIncrease) {
      action = "maintain";
      recommendedWeight = currentWeight;
      reasoning = `You reached ${repsText} reps at ${weightText}, but effort ran higher than planned (avg RIR ${round1(last.avgRir ?? 0)} vs your target ${config.targetRir} RIR). Hold all working sets at ${weightText} until you can hit ${targetSets}×${repMax} reps with ~${config.targetRir} RIR to spare.`;
      details.push(
        `Why wait? Grinding ${repMax} reps at RIR 0–${Math.max(0, (config.targetRir ?? 1) - 1)} usually means moving up to ${nextUp} ${config.unit} would cause form breakdown or stalled reps.`
      );
    } else {
      action = "increase";
      recommendedWeight = roundToIncrement(currentWeight + increment, increment);
      const rirNote =
        last.avgRir !== null ? ` with avg ${round1(last.avgRir)} RIR` : "";
      reasoning = `All ${targetSets} working sets hit ${repMax}+ reps (${repsText}) at ${weightText}${rirNote}. Move all working sets up by +${fmtNum(increment)} ${config.unit} to ${fmtNum(recommendedWeight)} ${config.unit} next session — aim for ${repMin}–${repMax} reps${rirPhrase}.`;
      details.push(
        `This +${fmtNum(increment)} ${config.unit} increase is a between-session step for the exercise (not added per set). It's completely normal if reps drop back toward ${repMin} on your first session at ${fmtNum(recommendedWeight)} ${config.unit}.`
      );
    }
  }
  // 4. Inside rep range -> maintain and push reps upward
  else {
    action = "maintain";
    recommendedWeight = currentWeight;
    const targetSetsRemaining = Math.max(
      0,
      targetSets - last.reps.slice(0, targetSets).filter((r) => r >= repMax).length
    );
    if (rirVeryFatigued) {
      reasoning = `Latest session: ${repsText} reps at ${weightText} very close to failure (avg RIR ${round1(last.avgRir ?? 0)}). Keep all working sets at ${weightText} next session and aim for cleaner reps${rirPhrase} before chasing more weight.`;
    } else {
      reasoning = `Latest session: ${repsText} reps at ${weightText}. Stay at ${weightText} for all working sets next session and try to add 1+ rep across sets${rirPhrase}. Once all ${targetSets} sets reach ${repMax} reps, the weight steps up by +${fmtNum(increment)} ${config.unit}.`;
      if (targetSetsRemaining > 0) {
        details.push(
          `${targetSetsRemaining} of ${targetSets} target working set${targetSetsRemaining === 1 ? " still needs" : "s still need"} to reach ${repMax} reps before progressing to ${fmtNum(roundToIncrement(currentWeight + increment, increment))} ${config.unit}.`
        );
      }
    }
  }

  if (plateauInfo.plateau && action === "maintain") {
    details.push(
      `Plateau indicator: flat performance across the last ${plateauInfo.count} sessions at ${weightText}. Consider adding rest, checking recovery, or taking a lighter week.`
    );
  }

  return {
    engineVersion: PROGRESSION_ENGINE_VERSION,
    exerciseId: config.exerciseId,
    strategy,
    action,
    recommendedWeight,
    recommendedRepMin: repMin,
    recommendedRepMax: repMax,
    recommendedTargetRir: config.targetRir,
    recommendedDurationSeconds: null,
    unit: config.unit,
    confidence: deriveConfidence(normalized.length, rirCoverageRatio, warnings.length),
    trend,
    reasoning,
    details,
    evidence: {
      sessionsAnalyzed: normalized.length,
      unitMismatchSkipped,
      currentWorkingWeight: currentWeight,
      lastRepsPerSet: last.reps,
      lastDurationsPerSet: last.durations,
      lastAverageRir: last.avgRir !== null ? round1(last.avgRir) : null,
      rirCoverageRatio,
      consecutivePoorSessions,
      consecutiveTopRangeSessions,
      totalVolumeTrendPct: volumeTrendPct,
      incrementUsed: increment,
      plateauDetected: plateauInfo.plateau,
      plateauSessions: plateauInfo.count,
      dataWarnings: warnings,
    },
  };
}
