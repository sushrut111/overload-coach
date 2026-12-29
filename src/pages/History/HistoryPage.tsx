import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { Calendar, ChevronRight, Clock, Play, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { UnitToggle } from "@/components/ui/unit-toggle";
import { useActiveWorkout, useCompletedWorkouts, useSettings } from "@/app/useAppData";
import {
  deleteWorkout,
  setExerciseUnit,
  startWorkoutFromHistory,
  type WorkoutDetail,
} from "@/db/repositories";
import {
  formatDate,
  formatDuration,
  formatNumber,
  resolveExerciseUnit,
  toDisplayWeight,
} from "@/lib/utils";
import { computeWorkoutStats, formatSetSummary } from "@/features/workouts/utils";
import { SET_TYPE_LABELS } from "@/features/exercises/labels";

export function HistoryPage() {
  const navigate = useNavigate();
  const completed = useCompletedWorkouts();
  const active = useActiveWorkout();
  const settings = useSettings();
  const [selected, setSelected] = React.useState<WorkoutDetail | null>(null);

  const handleDelete = async (detail: WorkoutDetail) => {
    if (
      !window.confirm(
        `Delete workout "${detail.workout.name}" from ${formatDate(
          detail.workout.completedAt ?? detail.workout.startedAt
        )}?`
      )
    ) {
      return;
    }
    await deleteWorkout(detail.workout.id);
    setSelected(null);
  };

  const handleRepeat = async (detail: WorkoutDetail) => {
    if (active) {
      navigate("/workout");
      return;
    }
    await startWorkoutFromHistory(detail.workout.id, { unit: "kg" });
    setSelected(null);
    navigate("/workout");
  };

  if (completed === undefined) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Loading history...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">History</h1>
        <p className="text-sm text-muted-foreground">
          {completed.length} completed workout{completed.length === 1 ? "" : "s"} stored
          locally.
        </p>
      </div>

      {/* Sub-navigation link to Analytics */}
      <div className="flex gap-2 lg:hidden">
        <Link
          to="/history"
          className="flex-1 rounded-lg border border-primary bg-primary/10 py-2 text-center text-xs font-medium text-primary"
        >
          Workout History
        </Link>
        <Link
          to="/analytics"
          className="flex-1 rounded-lg border bg-card py-2 text-center text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          Analytics
        </Link>
      </div>

      {completed.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <Calendar className="h-6 w-6 text-muted-foreground" />
            </div>
            <div>
              <h2 className="text-base font-semibold">No workouts logged yet</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Completed sessions appear here and remain strictly read-only historical
                records.
              </p>
            </div>
            <Button onClick={() => navigate("/workout")}>Start a Workout</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {completed.map((detail) => {
            const stats = computeWorkoutStats(detail);
            return (
              <Card
                key={detail.workout.id}
                onClick={() => setSelected(detail)}
                className="cursor-pointer transition-colors hover:border-primary/40"
              >
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate text-base font-semibold">
                          {detail.workout.name}
                        </h3>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                        <span>
                          {formatDate(
                            detail.workout.completedAt ?? detail.workout.startedAt
                          )}
                        </span>
                        {detail.workout.durationSeconds !== null && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="h-3 w-3" />
                            {formatDuration(detail.workout.durationSeconds)}
                          </span>
                        )}
                        <span className="tabular-nums">
                          {stats.workingSets} working set
                          {stats.workingSets === 1 ? "" : "s"}
                        </span>
                        <span className="tabular-nums">
                          {formatNumber(stats.totalVolume, 0)} {detail.workout.unit}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground mt-1" />
                  </div>

                  {detail.exercises.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {detail.exercises.slice(0, 4).map((ex) => (
                        <Badge key={ex.id} variant="secondary">
                          {ex.sets.filter((s) => s.completed).length}×{" "}
                          {ex.exerciseNameSnapshot}
                        </Badge>
                      ))}
                      {detail.exercises.length > 4 && (
                        <Badge variant="outline">
                          +{detail.exercises.length - 4} more
                        </Badge>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.workout.name ?? ""}
        description={
          selected
            ? `${formatDate(
                selected.workout.completedAt ?? selected.workout.startedAt
              )}${
                selected.workout.durationSeconds !== null
                  ? ` · ${formatDuration(selected.workout.durationSeconds)}`
                  : ""
              }`
            : undefined
        }
        maxWidthClass="max-w-xl"
        footer={
          selected && (
            <>
              <Button
                variant="destructive"
                size="sm"
                className="mr-auto"
                onClick={() => handleDelete(selected)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </Button>
              <Button variant="outline" size="sm" onClick={() => handleRepeat(selected)}>
                <Play className="h-3.5 w-3.5 fill-current" />
                {active ? "Go to Active" : "Start Again"}
              </Button>
              <Button size="sm" onClick={() => setSelected(null)}>
                Close
              </Button>
            </>
          )
        }
      >
        {selected && (
          <div className="space-y-4">
            {selected.workout.notes && (
              <div className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                {selected.workout.notes}
              </div>
            )}

            {selected.exercises.map((ex) => {
              const exUnit = resolveExerciseUnit(
                ex.exerciseId,
                settings.exerciseUnits,
                selected.workout.unit
              );
              return (
                <div key={ex.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold truncate">
                      {ex.exerciseNameSnapshot}
                    </div>
                    <UnitToggle
                      value={exUnit}
                      onChange={(next) => setExerciseUnit(ex.exerciseId, next)}
                      label={`Unit for ${ex.exerciseNameSnapshot}`}
                    />
                  </div>
                  {ex.notes && (
                    <p className="text-xs text-muted-foreground whitespace-pre-line">
                      {ex.notes}
                    </p>
                  )}
                  <div className="divide-y rounded-lg border bg-muted/20">
                    {ex.sets.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-muted-foreground">
                        No sets logged.
                      </div>
                    ) : (
                      ex.sets.map((s) => {
                        const displaySet = {
                          ...s,
                          weight: toDisplayWeight(
                            s.weight,
                            exUnit,
                            selected.workout.unit
                          ),
                        };
                        return (
                          <div
                            key={s.id}
                            className={`flex items-center justify-between gap-2 px-3 py-2 text-xs tabular-nums ${
                              !s.completed ? "opacity-50" : ""
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span className="w-6 font-medium text-muted-foreground">
                                #{s.setNumber}
                              </span>
                              <span className="font-medium">
                                {formatSetSummary(displaySet, exUnit)}
                              </span>
                              {s.setType !== "working" && (
                                <Badge variant="outline" className="py-0 text-[10px]">
                                  {SET_TYPE_LABELS[s.setType]}
                                </Badge>
                              )}
                            </div>
                            <span className="text-muted-foreground truncate max-w-[140px]">
                              {s.notes || (s.completed ? "" : "skipped")}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}
