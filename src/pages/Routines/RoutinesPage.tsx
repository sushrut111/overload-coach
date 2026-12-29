import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Copy, ListChecks, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  useActiveWorkout,
  useExerciseCatalogue,
  useRoutines,
  useSettings,
} from "@/app/useAppData";
import {
  deleteRoutine,
  duplicateRoutine,
  saveRoutine,
  startWorkoutFromRoutine,
  type RoutineWithExercises,
  type SaveRoutineInput,
} from "@/db/repositories";
import { RoutineEditorDialog } from "@/features/routines/RoutineEditorDialog";

export function RoutinesPage() {
  const navigate = useNavigate();
  const routines = useRoutines();
  const settings = useSettings();
  const active = useActiveWorkout();
  const { exercises, exerciseMap } = useExerciseCatalogue();

  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<RoutineWithExercises | null>(null);

  const handleSave = async (input: SaveRoutineInput) => {
    await saveRoutine(input);
  };

  const handleStart = async (routineId: string) => {
    if (active) {
      navigate("/workout");
      return;
    }
    await startWorkoutFromRoutine(routineId, {
      unit: "kg",
      exerciseMap,
    });
    navigate("/workout");
  };

  const handleDuplicate = async (routineId: string) => {
    await duplicateRoutine(routineId);
  };

  const handleDelete = async (name: string, routineId: string) => {
    if (!window.confirm(`Delete routine "${name}"? Past workouts will be preserved.`)) {
      return;
    }
    await deleteRoutine(routineId);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Routines</h1>
          <p className="text-sm text-muted-foreground">
            Reusable workout templates with target sets, rep ranges, and increments.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditing(null);
            setEditorOpen(true);
          }}
          className="w-full sm:w-auto"
        >
          <Plus className="h-4 w-4" />
          New Routine
        </Button>
      </div>

      {routines.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <ListChecks className="h-6 w-6 text-muted-foreground" />
            </div>
            <div>
              <h2 className="text-base font-semibold">Build your first routine</h2>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Save routines like Push, Pull, Legs, or Full Body A/B so you can start
                logging in one tap.
              </p>
            </div>
            <Button
              onClick={() => {
                setEditing(null);
                setEditorOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Create Routine
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {routines.map((entry) => {
            const { routine, exercises: items } = entry;
            return (
              <Card key={routine.id} className="flex flex-col">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="truncate">{routine.name}</CardTitle>
                      {routine.description && (
                        <CardDescription className="mt-1 line-clamp-2">
                          {routine.description}
                        </CardDescription>
                      )}
                    </div>
                    <Badge variant="outline" className="shrink-0 tabular-nums">
                      {items.length} ex
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="flex flex-1 flex-col gap-3">
                  <ul className="space-y-1.5 text-sm">
                    {items.slice(0, 5).map((item) => {
                      const meta = exerciseMap.get(item.exerciseId);
                      return (
                        <li
                          key={item.id}
                          className="flex items-center justify-between gap-2 text-muted-foreground"
                        >
                          <span className="truncate text-foreground/90">
                            {meta?.name ?? item.exerciseId}
                          </span>
                          <span className="shrink-0 tabular-nums text-xs">
                            {item.targetSets}×{item.repRangeMin}–{item.repRangeMax}
                          </span>
                        </li>
                      );
                    })}
                    {items.length > 5 && (
                      <li className="text-xs text-muted-foreground">
                        +{items.length - 5} more exercise
                        {items.length - 5 === 1 ? "" : "s"}
                      </li>
                    )}
                  </ul>

                  <div className="mt-auto flex items-center gap-2 pt-2">
                    <Button
                      size="sm"
                      className="flex-1"
                      onClick={() => handleStart(routine.id)}
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      {active ? "Resume Active" : "Start"}
                    </Button>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      onClick={() => {
                        setEditing(entry);
                        setEditorOpen(true);
                      }}
                      aria-label={`Edit ${routine.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      onClick={() => handleDuplicate(routine.id)}
                      aria-label={`Duplicate ${routine.name}`}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      onClick={() => handleDelete(routine.name, routine.id)}
                      aria-label={`Delete ${routine.name}`}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <RoutineEditorDialog
        open={editorOpen}
        editing={editing}
        exercises={exercises}
        exerciseMap={exerciseMap}
        defaultRestSeconds={settings.defaultRestSeconds}
        defaultIncrement={settings.defaultWeightIncrementKg}
        unit={settings.weightUnit}
        onClose={() => setEditorOpen(false)}
        onSave={handleSave}
      />
    </div>
  );
}
