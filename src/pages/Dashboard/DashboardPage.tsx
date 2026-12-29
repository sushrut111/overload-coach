import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Calendar,
  Dumbbell,
  ListChecks,
  Play,
  Plus,
  BookOpen,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  useActiveWorkout,
  useCompletedWorkouts,
  useExerciseCatalogue,
  useRoutines,
} from "@/app/useAppData";
import { startBlankWorkout, startWorkoutFromRoutine } from "@/db/repositories";
import { formatDuration, formatNumber, formatRelativeDate } from "@/lib/utils";
import { computeWorkoutStats } from "@/features/workouts/utils";

export function DashboardPage() {
  const navigate = useNavigate();
  const active = useActiveWorkout();
  const completed = useCompletedWorkouts() ?? [];
  const routines = useRoutines();
  const { exerciseMap, customExercises } = useExerciseCatalogue();

  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const workoutsThisWeek = completed.filter(
    (w) => new Date(w.workout.completedAt ?? w.workout.startedAt).getTime() >= weekAgo
  ).length;

  const handleQuickStart = async () => {
    await startBlankWorkout({ name: "Quick Workout", unit: "kg" });
    navigate("/workout");
  };

  const handleStartRoutine = async (routineId: string) => {
    await startWorkoutFromRoutine(routineId, {
      unit: "kg",
      exerciseMap,
    });
    navigate("/workout");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Overload Coach</h1>
          <p className="text-sm text-muted-foreground">
            Track your sessions locally. Built for fast, offline-first logging.
          </p>
        </div>
        {active ? (
          <Button size="lg" onClick={() => navigate("/workout")} className="w-full sm:w-auto">
            <Play className="h-4 w-4 fill-current" />
            Resume {active.workout.name}
          </Button>
        ) : (
          <Button size="lg" onClick={handleQuickStart} className="w-full sm:w-auto">
            <Plus className="h-4 w-4" />
            Start Empty Workout
          </Button>
        )}
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">This week</div>
            <div className="mt-1 tabular-nums text-2xl font-bold">{workoutsThisWeek}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Total workouts</div>
            <div className="mt-1 tabular-nums text-2xl font-bold">{completed.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Routines</div>
            <div className="mt-1 tabular-nums text-2xl font-bold">{routines.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Custom exercises</div>
            <div className="mt-1 tabular-nums text-2xl font-bold">
              {customExercises.length}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Active Banner */}
      {active && (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="success">In progress</Badge>
                <span className="font-semibold">{active.workout.name}</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {active.exercises.length} exercise
                {active.exercises.length === 1 ? "" : "s"} · Auto-saved locally
              </p>
            </div>
            <Button onClick={() => navigate("/workout")} size="sm">
              Continue Workout
              <ArrowRight className="h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Routines Quick Launch */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Your Routines</h2>
          <Link
            to="/routines"
            className="text-xs font-medium text-primary hover:underline"
          >
            Manage all
          </Link>
        </div>

        {routines.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center gap-3 p-6 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-muted">
                <ListChecks className="h-5 w-5 text-muted-foreground" />
              </div>
              <div>
                <p className="text-sm font-medium">No routines yet</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Create reusable templates with target sets, rep ranges, and weight
                  increments.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => navigate("/routines")}>
                <Plus className="h-4 w-4" />
                Create Routine
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {routines.slice(0, 4).map(({ routine, exercises }) => (
              <Card key={routine.id} className="flex flex-col">
                <CardHeader className="pb-2">
                  <CardTitle className="truncate">{routine.name}</CardTitle>
                  <CardDescription>
                    {exercises.length} exercise{exercises.length === 1 ? "" : "s"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="mt-auto pt-2">
                  <Button
                    variant={active ? "outline" : "default"}
                    size="sm"
                    className="w-full"
                    onClick={() => handleStartRoutine(routine.id)}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    {active ? "Resume Active Workout" : "Start Routine"}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Recent History */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Recent Workouts</h2>
          <Link
            to="/history"
            className="text-xs font-medium text-primary hover:underline"
          >
            View history
          </Link>
        </div>

        {completed.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center gap-2 p-6 text-center">
              <Calendar className="h-6 w-6 text-muted-foreground" />
              <p className="text-sm font-medium">No completed workouts yet</p>
              <p className="text-xs text-muted-foreground">
                Log your first session and it will show up here immediately.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2">
            {completed.slice(0, 3).map((detail) => {
              const stats = computeWorkoutStats(detail);
              return (
                <Link key={detail.workout.id} to="/history" className="block">
                  <Card className="transition-colors hover:border-primary/40">
                    <CardContent className="flex items-center justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">
                          {detail.workout.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                          <span>
                            {formatRelativeDate(
                              detail.workout.completedAt ?? detail.workout.startedAt
                            )}
                          </span>
                          {detail.workout.durationSeconds !== null && (
                            <>
                              <span>·</span>
                              <span className="tabular-nums">
                                {formatDuration(detail.workout.durationSeconds)}
                              </span>
                            </>
                          )}
                          <span>·</span>
                          <span className="tabular-nums">
                            {stats.workingSets} working set
                            {stats.workingSets === 1 ? "" : "s"}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="tabular-nums text-sm font-semibold">
                          {formatNumber(stats.totalVolume, 0)} {detail.workout.unit}
                        </div>
                        <div className="text-[11px] text-muted-foreground">volume</div>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Subtle shortcut to exercises */}
      <Card>
        <CardContent className="flex items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
              <BookOpen className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-sm font-medium">Exercise Library</div>
              <div className="text-xs text-muted-foreground">
                Browse 708 built-in exercises or add your own
              </div>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate("/exercises")}>
            <Dumbbell className="h-3.5 w-3.5" />
            Explore
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
