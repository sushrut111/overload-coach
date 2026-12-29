import * as React from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Dumbbell,
  MessageSquare,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { InfoTip } from "@/components/ui/info-tip";
import { UnitToggle } from "@/components/ui/unit-toggle";
import { ExercisePickerModal } from "@/components/ExercisePickerModal";
import { RestTimerBar } from "@/components/RestTimerBar";
import {
  useActiveWorkout,
  useExerciseCatalogue,
  useRoutines,
  useSettings,
} from "@/app/useAppData";
import {
  addExerciseToWorkout,
  addSetToWorkoutExercise,
  completeWorkout,
  deleteWorkout,
  deleteWorkoutSet,
  getExerciseSessionsForProgression,
  getLastCompletedSessionForExercise,
  moveWorkoutExercise,
  removeExerciseFromWorkout,
  setExerciseUnit,
  startBlankWorkout,
  startWorkoutFromRoutine,
  updateWorkoutExerciseNotes,
  updateWorkoutMeta,
  updateWorkoutSet,
  type PreviousExerciseSession,
  type WorkoutExerciseDetail,
} from "@/db/repositories";
import type { Exercise, SetType, WeightUnit, WorkoutSetRecord } from "@/db/schema";
import {
  evaluateProgression,
  type HistoricalSessionInput,
  type ProgressionInput,
} from "@/features/progression";
import { RecommendationBanner } from "@/features/progression/RecommendationBanner";
import {
  formatTimerClock,
  fromDisplayWeight,
  resolveExerciseUnit,
  toDisplayWeight,
} from "@/lib/utils";
import { computeWorkoutStats, formatSetSummary } from "@/features/workouts/utils";
import {
  triggerRestCompleteAlerts,
  unlockRestAudio,
} from "@/features/workouts/restAlerts";
import { SET_TYPE_LABELS } from "@/features/exercises/labels";

function SetRow({
  set,
  storedUnit,
  displayUnit,
  prevSet,
  prevUnit,
  onStartRest,
}: {
  set: WorkoutSetRecord;
  storedUnit: WeightUnit;
  displayUnit: WeightUnit;
  prevSet?: WorkoutSetRecord;
  prevUnit?: WeightUnit;
  onStartRest: () => void;
}) {
  const shownWeight = toDisplayWeight(set.weight, displayUnit, storedUnit);
  const shownPrevWeight = prevSet
    ? toDisplayWeight(prevSet.weight, displayUnit, prevUnit ?? storedUnit)
    : null;

  const [weightStr, setWeightStr] = React.useState(
    shownWeight !== null ? String(shownWeight) : ""
  );
  const [repsStr, setRepsStr] = React.useState(
    set.reps !== null ? String(set.reps) : ""
  );
  const [rirStr, setRirStr] = React.useState(set.rir !== null ? String(set.rir) : "");
  const [showNote, setShowNote] = React.useState(Boolean(set.notes));
  const [noteStr, setNoteStr] = React.useState(set.notes);

  React.useEffect(() => {
    setWeightStr(shownWeight !== null ? String(shownWeight) : "");
  }, [shownWeight, displayUnit]);
  React.useEffect(() => {
    setRepsStr(set.reps !== null ? String(set.reps) : "");
  }, [set.reps]);
  React.useEffect(() => {
    setRirStr(set.rir !== null ? String(set.rir) : "");
  }, [set.rir]);

  const commitWeight = async (raw: string) => {
    setWeightStr(raw);
    const trimmed = raw.trim();
    if (trimmed === "") {
      await updateWorkoutSet(set.id, { weight: null });
      return;
    }
    const n = Number(trimmed);
    if (!Number.isNaN(n) && n >= 0) {
      await updateWorkoutSet(set.id, {
        weight: fromDisplayWeight(n, displayUnit, storedUnit),
      });
    }
  };

  const commitReps = async (raw: string) => {
    setRepsStr(raw);
    const trimmed = raw.trim();
    if (trimmed === "") {
      await updateWorkoutSet(set.id, { reps: null });
      return;
    }
    const n = parseInt(trimmed, 10);
    if (!Number.isNaN(n) && n >= 0) {
      await updateWorkoutSet(set.id, { reps: n });
    }
  };

  const commitRir = async (raw: string) => {
    setRirStr(raw);
    const trimmed = raw.trim();
    if (trimmed === "") {
      await updateWorkoutSet(set.id, { rir: null });
      return;
    }
    const n = Number(trimmed);
    if (!Number.isNaN(n) && n >= 0 && n <= 10) {
      await updateWorkoutSet(set.id, { rir: n });
    }
  };

  const toggleCompleted = async () => {
    const next = !set.completed;
    await updateWorkoutSet(set.id, { completed: next });
    if (next) {
      onStartRest();
    }
  };

  return (
    <div
      className={`rounded-lg border px-2 py-2 transition-colors ${
        set.completed ? "border-success/40 bg-success/8" : "border-border bg-background"
      }`}
    >
      <div className="grid grid-cols-[2.5rem_1fr_1fr_0.8fr_2.4rem] items-center gap-1.5 sm:grid-cols-[4.5rem_1fr_1fr_0.8fr_2.6rem_2.2rem] sm:gap-2">
        <div className="flex flex-col items-center sm:items-start">
          <Select
            aria-label={`Set ${set.setNumber} type`}
            value={set.setType}
            onChange={(e) =>
              updateWorkoutSet(set.id, { setType: e.target.value as SetType })
            }
            className="h-8 px-1 text-[11px] font-semibold tabular-nums sm:px-2"
          >
            <option value="working">{set.setNumber}</option>
            <option value="warmup">W{set.setNumber}</option>
            <option value="dropset">D{set.setNumber}</option>
            <option value="failure">F{set.setNumber}</option>
          </Select>
        </div>

        <Input
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={weightStr}
          onChange={(e) => commitWeight(e.target.value)}
          placeholder={shownPrevWeight !== null ? String(shownPrevWeight) : displayUnit}
          aria-label={`Set ${set.setNumber} weight (${displayUnit})`}
          className="h-9 px-2 text-center tabular-nums"
        />

        <Input
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          value={repsStr}
          onChange={(e) => commitReps(e.target.value)}
          placeholder={prevSet?.reps !== null && prevSet?.reps !== undefined ? String(prevSet.reps) : "reps"}
          aria-label={`Set ${set.setNumber} reps`}
          className="h-9 px-2 text-center tabular-nums"
        />

        <Input
          type="number"
          inputMode="decimal"
          min={0}
          max={10}
          step={0.5}
          value={rirStr}
          onChange={(e) => commitRir(e.target.value)}
          placeholder="—"
          aria-label={`Set ${set.setNumber} RIR`}
          className="h-9 px-1 text-center tabular-nums"
        />

        <button
          type="button"
          onClick={toggleCompleted}
          aria-label={set.completed ? "Mark set incomplete" : "Mark set complete"}
          aria-pressed={set.completed}
          className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
            set.completed
              ? "border-success bg-success text-success-foreground"
              : "border-input bg-muted/50 text-muted-foreground hover:bg-accent"
          }`}
        >
          <Check className="h-4.5 w-4.5" />
        </button>

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => deleteWorkoutSet(set.id)}
          aria-label={`Remove set ${set.setNumber}`}
          className="hidden text-muted-foreground hover:text-destructive sm:inline-flex"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-2 truncate">
          {set.setType !== "working" && (
            <Badge variant="outline" className="py-0 text-[10px]">
              {SET_TYPE_LABELS[set.setType]}
            </Badge>
          )}
          {prevSet ? (
            <span className="truncate tabular-nums">
              Prev: {formatSetSummary({ ...prevSet, weight: shownPrevWeight }, displayUnit)}
            </span>
          ) : (
            <span>No previous set</span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowNote((v) => !v)}
            className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
          >
            <MessageSquare className="h-3 w-3" />
            {set.notes ? "Note" : "Add note"}
          </button>
          <button
            type="button"
            onClick={() => deleteWorkoutSet(set.id)}
            className="text-destructive/80 hover:text-destructive sm:hidden cursor-pointer"
          >
            Remove
          </button>
        </div>
      </div>

      {showNote && (
        <div className="mt-1.5 px-1">
          <Input
            value={noteStr}
            onChange={(e) => {
              setNoteStr(e.target.value);
              updateWorkoutSet(set.id, { notes: e.target.value });
            }}
            placeholder="Set note (e.g. slight pause, belt on)..."
            className="h-8 text-xs"
          />
        </div>
      )}
    </div>
  );
}

function WorkoutExerciseCard({
  workoutId,
  exercise,
  exerciseMeta,
  index,
  total,
  storedUnit,
  displayUnit,
  defaultRestSeconds,
  defaultIncrement,
  onStartRest,
}: {
  workoutId: string;
  exercise: WorkoutExerciseDetail;
  exerciseMeta?: Exercise;
  index: number;
  total: number;
  storedUnit: WeightUnit;
  displayUnit: WeightUnit;
  defaultRestSeconds: number;
  defaultIncrement: number;
  onStartRest: (seconds: number) => void;
}) {
  const [prevSession, setPrevSession] = React.useState<PreviousExerciseSession | null>(
    null
  );
  const [historySessions, setHistorySessions] = React.useState<
    HistoricalSessionInput[]
  >([]);
  const [showNotes, setShowNotes] = React.useState(Boolean(exercise.notes));
  const [notes, setNotes] = React.useState(exercise.notes);

  React.useEffect(() => {
    let cancelled = false;
    Promise.all([
      getLastCompletedSessionForExercise(exercise.exerciseId, workoutId),
      getExerciseSessionsForProgression(exercise.exerciseId),
    ]).then(([prev, sessions]) => {
      if (!cancelled) {
        setPrevSession(prev);
        setHistorySessions(sessions.filter((s) => s.workoutId !== workoutId));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [exercise.exerciseId, workoutId]);

  const progressionBundle = React.useMemo(() => {
    const input: ProgressionInput = {
      config: {
        exerciseId: exercise.exerciseId,
        name: exerciseMeta?.name ?? exercise.exerciseNameSnapshot,
        category: exerciseMeta?.category ?? "strength",
        forceType: exerciseMeta?.forceType ?? "push",
        equipment: exerciseMeta?.equipment ?? null,
        isUnilateral: exerciseMeta?.isUnilateral ?? false,
        isBodyweight: exerciseMeta?.isBodyweight ?? false,
        unit: storedUnit,
        targetSets: exercise.targetSets ?? Math.max(1, exercise.sets.length),
        repRangeMin: exercise.repRangeMin ?? 8,
        repRangeMax: exercise.repRangeMax ?? 12,
        targetRir: exercise.targetRir ?? 2,
        weightIncrement: exercise.weightIncrement ?? defaultIncrement,
      },
      sessions: historySessions,
    };
    return { input, result: evaluateProgression(input) };
  }, [exercise, exerciseMeta, storedUnit, defaultIncrement, historySessions]);

  const applyWeightToPendingSets = async (weight: number) => {
    const pending = exercise.sets.filter((s) => !s.completed && s.setType !== "warmup");
    await Promise.all(pending.map((s) => updateWorkoutSet(s.id, { weight })));
  };

  const restSeconds = exercise.restSeconds ?? defaultRestSeconds;
  const shownStep = exercise.weightIncrement
    ? toDisplayWeight(exercise.weightIncrement, displayUnit, storedUnit)
    : null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold">
              {exercise.exerciseNameSnapshot}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {exercise.targetSets && exercise.repRangeMin && exercise.repRangeMax && (
                <span className="inline-flex items-center gap-1">
                  <Badge variant="outline" className="tabular-nums">
                    Target: {exercise.targetSets}×{exercise.repRangeMin}–
                    {exercise.repRangeMax}
                    {exercise.targetRir !== null ? ` @${exercise.targetRir} RIR` : ""}
                  </Badge>
                  <InfoTip
                    label="Explain target sets, reps, and RIR"
                    title="Double-progression target"
                    align="left"
                  >
                    Aim for {exercise.targetSets} working sets between{" "}
                    {exercise.repRangeMin} and {exercise.repRangeMax} reps
                    {exercise.targetRir !== null
                      ? ` with about ${exercise.targetRir} reps left in the tank (RIR) at the end of each set`
                      : ""}
                    . Warm-up sets are ignored by the recommendation engine.
                  </InfoTip>
                </span>
              )}
              {shownStep !== null && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <span>
                    Step: +{shownStep} {displayUnit}
                  </span>
                  <InfoTip
                    label="Explain progression step"
                    title="Between-session weight step"
                    align="left"
                  >
                    Do not add +{shownStep} {displayUnit} on every set. This is the
                    amount added to your working weight the next session once all{" "}
                    {exercise.targetSets ?? 3} working sets reach{" "}
                    {exercise.repRangeMax ?? 12} reps with good RIR.
                  </InfoTip>
                </span>
              )}
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="h-3 w-3" />
                {restSeconds}s rest
              </span>
              <UnitToggle
                value={displayUnit}
                onChange={(next) => setExerciseUnit(exercise.exerciseId, next)}
                label={`Display unit for ${exercise.exerciseNameSnapshot}`}
              />
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={index === 0}
              onClick={() => moveWorkoutExercise(workoutId, exercise.id, "up")}
              aria-label="Move exercise up"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={index === total - 1}
              onClick={() => moveWorkoutExercise(workoutId, exercise.id, "down")}
              aria-label="Move exercise down"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                if (window.confirm(`Remove ${exercise.exerciseNameSnapshot}?`)) {
                  removeExerciseFromWorkout(exercise.id);
                }
              }}
              aria-label="Remove exercise"
              className="text-destructive hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-2.5">
        {historySessions.length > 0 && (
          <RecommendationBanner
            input={progressionBundle.input}
            result={progressionBundle.result}
            displayUnit={displayUnit}
            workoutId={workoutId}
            onApplyWeight={
              exercise.sets.some((s) => !s.completed && s.setType !== "warmup")
                ? applyWeightToPendingSets
                : undefined
            }
            compact
          />
        )}

        {showNotes ? (
          <Input
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              updateWorkoutExerciseNotes(exercise.id, e.target.value);
            }}
            placeholder="Exercise notes..."
            className="h-8 text-xs"
          />
        ) : (
          <button
            type="button"
            onClick={() => setShowNotes(true)}
            className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
          >
            + Add exercise note
          </button>
        )}

        <div className="grid grid-cols-[2.5rem_1fr_1fr_0.8fr_2.4rem] gap-1.5 px-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground sm:grid-cols-[4.5rem_1fr_1fr_0.8fr_2.6rem_2.2rem] sm:gap-2">
          <div className="text-center sm:text-left">Set</div>
          <div className="text-center">{displayUnit}</div>
          <div className="text-center">Reps</div>
          <div className="flex items-center justify-center gap-0.5">
            <span>RIR</span>
            <InfoTip label="What is RIR?" title="Reps in Reserve (RIR)" align="right">
              How many more clean reps you could still do at the end of the set. 0 =
              failure, 1 = 1 rep left, 2 = 2 reps left. Logging RIR helps prevent
              premature weight jumps.
            </InfoTip>
          </div>
          <div className="text-center">Done</div>
          <div className="hidden sm:block" />
        </div>

        <div className="space-y-2">
          {exercise.sets.map((set, i) => (
            <SetRow
              key={set.id}
              set={set}
              storedUnit={storedUnit}
              displayUnit={displayUnit}
              prevSet={prevSession?.sets[i]}
              prevUnit={prevSession?.unit}
              onStartRest={() => {
                if (restSeconds > 0) onStartRest(restSeconds);
              }}
            />
          ))}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full"
          onClick={() => addSetToWorkoutExercise(exercise.id)}
        >
          <Plus className="h-3.5 w-3.5" />
          Add Set
        </Button>
      </CardContent>
    </Card>
  );
}

export function WorkoutPage() {
  const navigate = useNavigate();
  const active = useActiveWorkout();
  const routines = useRoutines();
  const settings = useSettings();
  const { exercises, exerciseMap } = useExerciseCatalogue();

  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [elapsed, setElapsed] = React.useState(0);
  const [restEndsAt, setRestEndsAt] = React.useState<number | null>(null);
  const [restRemaining, setRestRemaining] = React.useState<number | null>(null);
  const [restTotal, setRestTotal] = React.useState(settings.defaultRestSeconds);
  const alertedForRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    if (!active) return;
    const tick = () => {
      const start = new Date(active.workout.startedAt).getTime();
      setElapsed(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [active]);

  React.useEffect(() => {
    if (restEndsAt === null) {
      setRestRemaining(null);
      return;
    }

    const sync = () => {
      const secsLeft = Math.max(0, Math.ceil((restEndsAt - Date.now()) / 1000));
      setRestRemaining(secsLeft);
      if (secsLeft === 0 && alertedForRef.current !== restEndsAt) {
        alertedForRef.current = restEndsAt;
        triggerRestCompleteAlerts({
          sound: settings.restSoundEnabled ?? true,
          vibration: settings.restVibrationEnabled ?? true,
          notifications: settings.restNotificationsEnabled ?? false,
        });
      }
    };

    sync();
    const id = window.setInterval(sync, 250);
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [
    restEndsAt,
    settings.restSoundEnabled,
    settings.restVibrationEnabled,
    settings.restNotificationsEnabled,
  ]);

  const startRest = (seconds: number) => {
    unlockRestAudio();
    const target = Date.now() + seconds * 1000;
    alertedForRef.current = null;
    setRestTotal(seconds);
    setRestEndsAt(target);
    setRestRemaining(seconds);
  };

  const adjustRest = (delta: number) => {
    setRestEndsAt((prev) => {
      const base = prev !== null ? Math.max(Date.now(), prev) : Date.now();
      const next = base + delta * 1000;
      if (next <= Date.now()) {
        alertedForRef.current = next;
        setRestRemaining(0);
        return next;
      }
      alertedForRef.current = null;
      return next;
    });
  };

  const dismissRest = () => {
    alertedForRef.current = null;
    setRestEndsAt(null);
    setRestRemaining(null);
  };

  if (active === undefined) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Loading workout...
      </div>
    );
  }

  if (active === null) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Start a Workout</h1>
          <p className="text-sm text-muted-foreground">
            Begin an empty session or launch one of your saved routines.
          </p>
        </div>

        <Button
          size="lg"
          className="w-full sm:w-auto"
          onClick={() =>
            startBlankWorkout({ name: "Quick Workout", unit: "kg" })
          }
        >
          <Plus className="h-4 w-4" />
          Start Empty Workout
        </Button>

        {routines.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
              From a routine
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {routines.map(({ routine, exercises: items }) => (
                <Card key={routine.id}>
                  <CardContent className="flex items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{routine.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {items.length} exercise{items.length === 1 ? "" : "s"}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      onClick={() =>
                        startWorkoutFromRoutine(routine.id, {
                          unit: "kg",
                          exerciseMap,
                        })
                      }
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Start
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const stats = computeWorkoutStats(active);

  const handleFinish = async () => {
    if (stats.completedSets === 0) {
      const ok = window.confirm(
        "No sets are marked complete yet. Save this workout anyway?"
      );
      if (!ok) return;
    }
    await completeWorkout(active.workout.id);
    dismissRest();
    navigate("/history");
  };

  const handleDiscard = async () => {
    if (
      !window.confirm(
        "Discard this in-progress workout? Logged sets in this session will be deleted."
      )
    ) {
      return;
    }
    await deleteWorkout(active.workout.id);
    dismissRest();
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex-1 min-w-0 space-y-1.5">
          <Input
            value={active.workout.name}
            onChange={(e) =>
              updateWorkoutMeta(active.workout.id, { name: e.target.value })
            }
            aria-label="Workout name"
            className="h-auto border-transparent bg-transparent px-0 py-0 text-2xl font-bold tracking-tight focus-visible:border-input focus-visible:px-2 focus-visible:py-1"
          />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <Clock className="h-3.5 w-3.5 text-primary" />
              {formatTimerClock(elapsed)}
            </span>
            <span>{stats.completedSets} sets done</span>
            <span>
              {stats.totalVolume} {active.workout.unit} volume
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={handleDiscard}>
            Discard
          </Button>
          <Button variant="success" size="sm" onClick={handleFinish}>
            <Check className="h-4 w-4" />
            Finish Workout
          </Button>
        </div>
      </div>

      {/* Workout notes */}
      <Textarea
        value={active.workout.notes}
        onChange={(e) =>
          updateWorkoutMeta(active.workout.id, { notes: e.target.value })
        }
        placeholder="Session notes (sleep, energy, soreness, warm-up)..."
        className="min-h-[54px] text-xs"
      />

      {/* Exercises */}
      {active.exercises.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
            <Dumbbell className="h-7 w-7 text-muted-foreground" />
            <p className="text-sm font-medium">No exercises added yet</p>
            <Button onClick={() => setPickerOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Exercise
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {active.exercises.map((ex, idx) => (
            <WorkoutExerciseCard
              key={ex.id}
              workoutId={active.workout.id}
              exercise={ex}
              exerciseMeta={exerciseMap.get(ex.exerciseId)}
              index={idx}
              total={active.exercises.length}
              storedUnit={active.workout.unit}
              displayUnit={resolveExerciseUnit(
                ex.exerciseId,
                settings.exerciseUnits,
                active.workout.unit
              )}
              defaultRestSeconds={settings.defaultRestSeconds}
              defaultIncrement={settings.defaultWeightIncrementKg}
              onStartRest={startRest}
            />
          ))}
        </div>
      )}

      <Button
        variant="outline"
        size="lg"
        className="w-full"
        onClick={() => setPickerOpen(true)}
      >
        <Plus className="h-4 w-4" />
        Add Exercise
      </Button>

      <ExercisePickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        exercises={exercises}
        onSelect={(ex) =>
          addExerciseToWorkout(active.workout.id, ex, {
            restSeconds: settings.defaultRestSeconds,
            weightIncrement: settings.defaultWeightIncrementKg,
          })
        }
      />

      <RestTimerBar
        remainingSeconds={restRemaining}
        totalSeconds={restTotal}
        onAdjust={adjustRest}
        onRestart={() => startRest(restTotal)}
        onDismiss={dismissRest}
      />
    </div>
  );
}
