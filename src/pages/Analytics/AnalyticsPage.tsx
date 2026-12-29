import * as React from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  BarChart3,
  Flame,
  TrendingUp,
  Trophy,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/form";
import { UnitToggle } from "@/components/ui/unit-toggle";
import {
  useCompletedWorkouts,
  useExerciseCatalogue,
  useRecommendations,
  useSettings,
} from "@/app/useAppData";
import { setExerciseUnit } from "@/db/repositories";
import {
  TIME_RANGE_OPTIONS,
  buildExerciseSeries,
  buildWeeklyConsistency,
  compareRecommendationsWithActuals,
  computeExercisePRs,
  computeWeekStreak,
  detectPlateausAcrossExercises,
  filterWorkoutsByRange,
  listTrackedExercises,
  type TimeRangeKey,
} from "@/features/analytics/metrics";
import { evaluateProgression, type ProgressionInput } from "@/features/progression";
import { RecommendationBanner } from "@/features/progression/RecommendationBanner";
import {
  formatDate,
  formatNumber,
  resolveExerciseUnit,
  toDisplayWeight,
} from "@/lib/utils";

export function AnalyticsPage() {
  const completed = useCompletedWorkouts();
  const recommendations = useRecommendations();
  const settings = useSettings();
  const { exerciseMap } = useExerciseCatalogue();

  const [range, setRange] = React.useState<TimeRangeKey>("12w");
  const [selectedExerciseId, setSelectedExerciseId] = React.useState<string>("");

  const filteredWorkouts = React.useMemo(
    () => filterWorkoutsByRange(completed ?? [], range),
    [completed, range]
  );

  const trackedExercises = React.useMemo(
    () => listTrackedExercises(completed ?? []),
    [completed]
  );

  React.useEffect(() => {
    if (!selectedExerciseId && trackedExercises.length > 0) {
      setSelectedExerciseId(trackedExercises[0].exerciseId);
    }
  }, [selectedExerciseId, trackedExercises]);

  const weekly = React.useMemo(
    () => buildWeeklyConsistency(filteredWorkouts, range),
    [filteredWorkouts, range]
  );
  const weekStreak = React.useMemo(
    () => computeWeekStreak(completed ?? []),
    [completed]
  );
  const plateaus = React.useMemo(
    () => detectPlateausAcrossExercises(completed ?? []),
    [completed]
  );

  const totalRangeVolume = React.useMemo(
    () => Math.round(weekly.reduce((acc, w) => acc + w.totalVolume, 0)),
    [weekly]
  );

  const selectedUnit = selectedExerciseId
    ? resolveExerciseUnit(
        selectedExerciseId,
        settings.exerciseUnits,
        settings.weightUnit
      )
    : settings.weightUnit;

  const series = React.useMemo(() => {
    const raw = selectedExerciseId
      ? buildExerciseSeries(filteredWorkouts, selectedExerciseId)
      : [];
    return raw.map((p) => ({
      ...p,
      displayUnit: selectedUnit,
      maxWeight: toDisplayWeight(p.maxWeight, selectedUnit, p.unit),
      bestE1rm: toDisplayWeight(p.bestE1rm, selectedUnit, p.unit),
      totalVolume: toDisplayWeight(p.totalVolume, selectedUnit, p.unit) ?? p.totalVolume,
    }));
  }, [filteredWorkouts, selectedExerciseId, selectedUnit]);

  const allTimeSeries = React.useMemo(
    () => (selectedExerciseId ? buildExerciseSeries(completed ?? [], selectedExerciseId) : []),
    [completed, selectedExerciseId]
  );

  const prs = React.useMemo(
    () =>
      selectedExerciseId
        ? computeExercisePRs(completed ?? [], selectedExerciseId)
        : null,
    [completed, selectedExerciseId]
  );

  const progressionBundle = React.useMemo<{
    input: ProgressionInput;
    result: ReturnType<typeof evaluateProgression>;
  } | null>(() => {
    if (!selectedExerciseId || !completed) return null;
    const meta = exerciseMap.get(selectedExerciseId);
    const sessions = completed
      .filter((w) => w.exercises.some((e) => e.exerciseId === selectedExerciseId))
      .map((w) => ({
        workoutId: w.workout.id,
        completedAt: w.workout.completedAt ?? w.workout.startedAt,
        unit: w.workout.unit,
        sets: w.exercises
          .filter((e) => e.exerciseId === selectedExerciseId)
          .flatMap((e) => e.sets)
          .map((s) => ({
            weight: s.weight,
            reps: s.reps,
            rir: s.rir,
            durationSeconds: s.durationSeconds,
            setType: s.setType,
            completed: s.completed,
          })),
      }));

    // Pull latest exercise target config from history if present
    const latestExConfig = completed
      .flatMap((w) => w.exercises)
      .find((e) => e.exerciseId === selectedExerciseId);

    const input: ProgressionInput = {
      config: {
        exerciseId: selectedExerciseId,
        name: meta?.name ?? latestExConfig?.exerciseNameSnapshot ?? selectedExerciseId,
        category: meta?.category ?? "strength",
        forceType: meta?.forceType ?? "push",
        equipment: meta?.equipment ?? null,
        isUnilateral: meta?.isUnilateral ?? false,
        isBodyweight: meta?.isBodyweight ?? false,
        unit: "kg",
        targetSets: latestExConfig?.targetSets ?? 3,
        repRangeMin: latestExConfig?.repRangeMin ?? 8,
        repRangeMax: latestExConfig?.repRangeMax ?? 12,
        targetRir: latestExConfig?.targetRir ?? 2,
        weightIncrement:
          latestExConfig?.weightIncrement ?? settings.defaultWeightIncrementKg,
      },
      sessions,
    };
    return { input, result: evaluateProgression(input) };
  }, [selectedExerciseId, completed, exerciseMap, settings]);

  const exerciseRecs = React.useMemo(
    () =>
      compareRecommendationsWithActuals(
        recommendations.filter((r) => r.exerciseId === selectedExerciseId),
        completed ?? []
      ),
    [recommendations, selectedExerciseId, completed]
  );

  if (completed === undefined) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Loading analytics...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Mobile History/Analytics Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Analytics & Progress</h1>
          <p className="text-sm text-muted-foreground">
            Deterministic progression trends, personal records, and consistency.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border bg-muted/40 p-1 self-start sm:self-auto">
          {TIME_RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setRange(opt.value)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                range === opt.value
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sub-navigation link to History */}
      <div className="flex gap-2 lg:hidden">
        <Link
          to="/history"
          className="flex-1 rounded-lg border bg-card py-2 text-center text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          Workout History
        </Link>
        <Link
          to="/analytics"
          className="flex-1 rounded-lg border border-primary bg-primary/10 py-2 text-center text-xs font-medium text-primary"
        >
          Analytics
        </Link>
      </div>

      {completed.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <BarChart3 className="h-6 w-6 text-muted-foreground" />
            </div>
            <div>
              <h2 className="text-base font-semibold">No analytics data yet</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Complete a few workouts to unlock progression charts, estimated 1RM, PRs,
                and plateau tracking.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Overview KPIs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Sessions ({range.toUpperCase()})</div>
                <div className="mt-1 tabular-nums text-2xl font-bold">
                  {filteredWorkouts.length}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Flame className="h-3.5 w-3.5 text-warning" />
                  Week streak
                </div>
                <div className="mt-1 tabular-nums text-2xl font-bold">
                  {weekStreak}w
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Total volume</div>
                <div className="mt-1 tabular-nums text-2xl font-bold">
                  {formatNumber(totalRangeVolume, 0)}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    {settings.weightUnit}
                  </span>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Plateau alerts</div>
                <div className="mt-1 tabular-nums text-2xl font-bold">
                  {plateaus.length}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Weekly Consistency Chart */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle>Workout Consistency</CardTitle>
              <CardDescription>Completed sessions per week</CardDescription>
            </CardHeader>
            <CardContent className="h-52 pt-2">
              {weekly.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                  No workouts in selected range.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weekly} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="weekLabel"
                      tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--card)",
                        borderColor: "var(--border)",
                        borderRadius: "0.75rem",
                        fontSize: "12px",
                      }}
                    />
                    <Bar
                      dataKey="workouts"
                      name="Sessions"
                      fill="var(--primary)"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          {/* Plateau Alerts */}
          {plateaus.length > 0 && (
            <Card className="border-warning/40 bg-warning/5">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <AlertTriangle className="h-4 w-4 text-warning" />
                  Possible Plateaus
                </CardTitle>
                <CardDescription>
                  Exercises with 3+ recent sessions at the same weight and no rep gain.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2 pt-1">
                {plateaus.map((p) => (
                  <button
                    key={p.exerciseId}
                    type="button"
                    onClick={() => setSelectedExerciseId(p.exerciseId)}
                    className="rounded-full border border-warning/40 bg-background px-3 py-1 text-xs font-medium hover:bg-accent cursor-pointer"
                  >
                    {p.name} ({p.sessions} sessions
                    {p.weight !== null ? ` @ ${p.weight} ${p.unit}` : ""})
                  </button>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Exercise Breakdown */}
          {trackedExercises.length > 0 && (
            <div className="space-y-4 pt-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <TrendingUp className="h-4 w-4 text-primary" />
                  Exercise Trends
                </h2>
                <div className="flex items-center gap-2">
                  <Select
                    value={selectedExerciseId}
                    onChange={(e) => setSelectedExerciseId(e.target.value)}
                    className="flex-1 sm:w-64"
                    aria-label="Select exercise"
                  >
                    {trackedExercises.map((ex) => (
                      <option key={ex.exerciseId} value={ex.exerciseId}>
                        {ex.name} ({ex.sessionCount})
                      </option>
                    ))}
                  </Select>
                  <UnitToggle
                    value={selectedUnit}
                    onChange={(next) => setExerciseUnit(selectedExerciseId, next)}
                    size="sm"
                    label="Display unit for selected exercise"
                  />
                </div>
              </div>

              {progressionBundle && (
                <RecommendationBanner
                  input={progressionBundle.input}
                  result={progressionBundle.result}
                  displayUnit={selectedUnit}
                />
              )}

              {/* Personal Records */}
              {prs && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Card>
                    <CardContent className="p-3.5">
                      <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Trophy className="h-3 w-3 text-warning" />
                        Heaviest weight
                      </div>
                      <div className="mt-1 tabular-nums text-lg font-bold">
                        {prs.heaviestWeight
                          ? `${toDisplayWeight(prs.heaviestWeight.value, selectedUnit, prs.heaviestWeight.unit)} ${selectedUnit}`
                          : "—"}
                      </div>
                      {prs.heaviestWeight?.reps !== null && prs.heaviestWeight && (
                        <div className="text-[11px] text-muted-foreground tabular-nums">
                          {prs.heaviestWeight.reps} reps ·{" "}
                          {formatDate(prs.heaviestWeight.dateIso)}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardContent className="p-3.5">
                      <div className="text-[11px] text-muted-foreground">
                        Best est. 1RM
                      </div>
                      <div className="mt-1 tabular-nums text-lg font-bold">
                        {prs.bestE1rm
                          ? `~${toDisplayWeight(prs.bestE1rm.value, selectedUnit, prs.bestE1rm.unit)} ${selectedUnit}`
                          : "—"}
                      </div>
                      {prs.bestE1rm && (
                        <div className="text-[11px] text-muted-foreground tabular-nums">
                          from{" "}
                          {toDisplayWeight(prs.bestE1rm.weight, selectedUnit, prs.bestE1rm.unit)}
                          ×{prs.bestE1rm.reps} (Epley)
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardContent className="p-3.5">
                      <div className="text-[11px] text-muted-foreground">
                        Best set volume
                      </div>
                      <div className="mt-1 tabular-nums text-lg font-bold">
                        {prs.bestSetVolume
                          ? `${formatNumber(toDisplayWeight(prs.bestSetVolume.value, selectedUnit, prs.bestSetVolume.unit) ?? 0, 0)} ${selectedUnit}`
                          : "—"}
                      </div>
                      {prs.bestSetVolume && (
                        <div className="text-[11px] text-muted-foreground tabular-nums">
                          {toDisplayWeight(prs.bestSetVolume.weight, selectedUnit, prs.bestSetVolume.unit)}
                          ×{prs.bestSetVolume.reps}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardContent className="p-3.5">
                      <div className="text-[11px] text-muted-foreground">
                        Most reps @ top wt
                      </div>
                      <div className="mt-1 tabular-nums text-lg font-bold">
                        {prs.mostRepsAtTopWeight
                          ? `${prs.mostRepsAtTopWeight.reps} reps`
                          : "—"}
                      </div>
                      {prs.mostRepsAtTopWeight && (
                        <div className="text-[11px] text-muted-foreground tabular-nums">
                          @{" "}
                          {toDisplayWeight(
                            prs.mostRepsAtTopWeight.weight,
                            selectedUnit,
                            prs.mostRepsAtTopWeight.unit
                          )}{" "}
                          {selectedUnit}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              )}

              {/* Charts */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Top Working Weight</CardTitle>
                    <CardDescription>
                      Heaviest completed working set per session
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="h-56 pt-2">
                    {series.filter((p) => p.maxWeight !== null).length === 0 ? (
                      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                        No weighted sets in this range.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={series} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                          <XAxis
                            dataKey="dateLabel"
                            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <YAxis
                            domain={["auto", "auto"]}
                            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "var(--card)",
                              borderColor: "var(--border)",
                              borderRadius: "0.75rem",
                              fontSize: "12px",
                            }}
                          />
                          <Line
                            type="monotone"
                            dataKey="maxWeight"
                            name={`Max weight (${selectedUnit})`}
                            stroke="var(--primary)"
                            strokeWidth={2.5}
                            dot={{ r: 3.5 }}
                            connectNulls
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Estimated 1RM (est.)</CardTitle>
                    <CardDescription>
                      Epley approximation; suppressed above 15 reps to avoid noise
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="h-56 pt-2">
                    {series.filter((p) => p.bestE1rm !== null).length === 0 ? (
                      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                        Not enough weighted sets (≤15 reps) in this range.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={series} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                          <XAxis
                            dataKey="dateLabel"
                            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <YAxis
                            domain={["auto", "auto"]}
                            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "var(--card)",
                              borderColor: "var(--border)",
                              borderRadius: "0.75rem",
                              fontSize: "12px",
                            }}
                          />
                          <Line
                            type="monotone"
                            dataKey="bestE1rm"
                            name={`est. 1RM (${selectedUnit})`}
                            stroke="var(--success)"
                            strokeWidth={2.5}
                            dot={{ r: 3.5 }}
                            connectNulls
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </CardContent>
                </Card>

                <Card className="md:col-span-2">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Session Volume & Total Reps</CardTitle>
                    <CardDescription>
                      Working-set tonnage per session (excludes warm-ups)
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="h-56 pt-2">
                    {series.length === 0 ? (
                      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                        No sessions in this range.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={series} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                          <XAxis
                            dataKey="dateLabel"
                            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <YAxis
                            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "var(--card)",
                              borderColor: "var(--border)",
                              borderRadius: "0.75rem",
                              fontSize: "12px",
                            }}
                          />
                          <Bar
                            dataKey="totalVolume"
                            name={`Volume (${selectedUnit})`}
                            fill="var(--primary)"
                            radius={[6, 6, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Exercise Session History Table */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Performance History</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">Date</th>
                        <th className="py-2 pr-3 font-medium">Working sets</th>
                        <th className="py-2 pr-3 font-medium text-right">Avg RIR</th>
                        <th className="py-2 text-right font-medium">Volume</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y tabular-nums">
                      {[...allTimeSeries].reverse().slice(0, 12).map((p) => {
                        const convertedSummary =
                          selectedUnit === p.unit
                            ? p.setsSummary
                            : p.setsSummary.replace(
                                /(\d+(?:\.\d+)?)×/g,
                                (_, wStr: string) =>
                                  `${toDisplayWeight(Number(wStr), selectedUnit, p.unit)}×`
                              );
                        return (
                          <tr key={p.workoutId}>
                            <td className="py-2 pr-3 whitespace-nowrap">
                              {formatDate(p.dateIso)}
                            </td>
                            <td className="py-2 pr-3">{convertedSummary}</td>
                            <td className="py-2 pr-3 text-right text-muted-foreground">
                              {p.avgRir !== null ? p.avgRir : "—"}
                            </td>
                            <td className="py-2 text-right whitespace-nowrap">
                              {formatNumber(
                                toDisplayWeight(p.totalVolume, selectedUnit, p.unit) ?? 0,
                                0
                              )}{" "}
                              {selectedUnit}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              {/* Saved Recommendations vs Actuals */}
              {exerciseRecs.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">
                      Saved Recommendations vs Actual
                    </CardTitle>
                    <CardDescription>
                      Recorded snapshots compared against your next logged session
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {exerciseRecs.slice(0, 8).map((item) => {
                      const rec = item.recommendation;
                      const shownRecW = toDisplayWeight(
                        rec.recommendedWeight,
                        selectedUnit,
                        "kg"
                      );
                      const shownOvW = toDisplayWeight(
                        rec.overrideWeight ?? null,
                        selectedUnit,
                        "kg"
                      );
                      const shownActualW = toDisplayWeight(
                        item.actualNextWeight,
                        selectedUnit,
                        "kg"
                      );
                      return (
                        <div
                          key={rec.id}
                          className="rounded-lg border bg-muted/25 p-3 text-xs space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="outline" className="capitalize">
                                {rec.action}
                              </Badge>
                              {shownRecW !== null && (
                                <span className="font-semibold tabular-nums">
                                  Rec: {shownRecW} {selectedUnit}
                                </span>
                              )}
                              {rec.overridden && (
                                <Badge variant="warning">
                                  Override:{" "}
                                  {shownOvW !== null
                                    ? `${shownOvW} ${selectedUnit}`
                                    : "yes"}
                                </Badge>
                              )}
                            </div>
                            <span className="text-muted-foreground">
                              {formatDate(rec.createdAt)}
                            </span>
                          </div>
                          {shownActualW !== null ? (
                            <div className="flex flex-wrap items-center gap-2 text-muted-foreground tabular-nums">
                              <span>
                                Next actual: {shownActualW} {selectedUnit} (
                                {item.actualNextReps} reps) on{" "}
                                {formatDate(item.actualDateIso!)}
                              </span>
                              {item.metWeightTarget !== null && (
                                <Badge
                                  variant={item.metWeightTarget ? "success" : "secondary"}
                                  className="py-0 text-[10px]"
                                >
                                  {item.metWeightTarget ? "Hit target" : "Below target"}
                                </Badge>
                              )}
                            </div>
                          ) : (
                            <div className="text-muted-foreground">
                              Awaiting next completed session.
                            </div>
                          )}
                          {rec.overrideNote && (
                            <div className="text-muted-foreground italic">
                              Note: {rec.overrideNote}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
