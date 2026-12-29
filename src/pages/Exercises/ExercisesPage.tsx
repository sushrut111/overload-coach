import * as React from "react";
import { ChevronRight, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { useExerciseCatalogue, useSettings } from "@/app/useAppData";
import {
  filterExercises,
  getAvailableEquipment,
  getAvailableMuscles,
} from "@/features/exercises/catalogue";
import { CATEGORY_OPTIONS, formatTaxonomyLabel } from "@/features/exercises/labels";
import { ExerciseDetailDialog } from "@/features/exercises/ExerciseDetailDialog";
import { CustomExerciseDialog } from "@/features/exercises/CustomExerciseDialog";
import type { Exercise, ExerciseCategory } from "@/db/schema";
import {
  createCustomExercise,
  deleteCustomExercise,
  updateCustomExercise,
  type CustomExerciseInput,
} from "@/db/repositories";

export function ExercisesPage() {
  const { exercises, customExercises } = useExerciseCatalogue();
  const settings = useSettings();

  const [query, setQuery] = React.useState("");
  const [muscle, setMuscle] = React.useState("all");
  const [equipment, setEquipment] = React.useState("all");
  const [category, setCategory] = React.useState<ExerciseCategory | "all">("all");
  const [source, setSource] = React.useState<"all" | "builtin" | "custom">("all");
  const [limit, setLimit] = React.useState(40);

  const [selected, setSelected] = React.useState<Exercise | null>(null);
  const [customOpen, setCustomOpen] = React.useState(false);
  const [editingCustom, setEditingCustom] = React.useState<Exercise | null>(null);

  const muscles = React.useMemo(() => getAvailableMuscles(exercises), [exercises]);
  const equipmentList = React.useMemo(
    () => getAvailableEquipment(exercises),
    [exercises]
  );

  const filtered = React.useMemo(
    () => filterExercises(exercises, { query, muscle, equipment, category, source }),
    [exercises, query, muscle, equipment, category, source]
  );

  React.useEffect(() => {
    setLimit(40);
  }, [query, muscle, equipment, category, source]);

  const hasFilters =
    query !== "" ||
    muscle !== "all" ||
    equipment !== "all" ||
    category !== "all" ||
    source !== "all";

  const clearFilters = () => {
    setQuery("");
    setMuscle("all");
    setEquipment("all");
    setCategory("all");
    setSource("all");
  };

  const handleSaveCustom = async (data: CustomExerciseInput, editingId?: string) => {
    if (editingId) {
      const updated = await updateCustomExercise(editingId, data);
      setSelected(updated);
    } else {
      await createCustomExercise(data);
    }
  };

  const handleDeleteCustom = async (ex: Exercise) => {
    if (!window.confirm(`Delete custom exercise "${ex.name}"?`)) return;
    await deleteCustomExercise(ex.id);
    setSelected(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Exercises</h1>
          <p className="text-sm text-muted-foreground">
            {exercises.length} total ({customExercises.length} custom)
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingCustom(null);
            setCustomOpen(true);
          }}
          className="w-full sm:w-auto"
        >
          <Plus className="h-4 w-4" />
          New Custom Exercise
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="space-y-3 p-3.5 sm:p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search exercises, muscles, equipment, or aliases..."
              className="pl-9 pr-9"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Select
              aria-label="Filter by muscle group"
              value={muscle}
              onChange={(e) => setMuscle(e.target.value)}
            >
              <option value="all">All muscles</option>
              {muscles.map((m) => (
                <option key={m} value={m}>
                  {formatTaxonomyLabel(m)}
                </option>
              ))}
            </Select>

            <Select
              aria-label="Filter by equipment"
              value={equipment}
              onChange={(e) => setEquipment(e.target.value)}
            >
              <option value="all">All equipment</option>
              <option value="__bodyweight__">Bodyweight</option>
              {equipmentList.map((eq) => (
                <option key={eq} value={eq}>
                  {formatTaxonomyLabel(eq)}
                </option>
              ))}
            </Select>

            <Select
              aria-label="Filter by category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExerciseCategory | "all")}
            >
              <option value="all">All categories</option>
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>

            <Select
              aria-label="Filter by source"
              value={source}
              onChange={(e) =>
                setSource(e.target.value as "all" | "builtin" | "custom")
              }
            >
              <option value="all">All sources</option>
              <option value="builtin">Built-in (RepDB)</option>
              <option value="custom">Custom only</option>
            </Select>
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Showing {Math.min(limit, filtered.length)} of {filtered.length} exercise
              {filtered.length === 1 ? "" : "s"}
            </span>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="font-medium text-primary hover:underline"
              >
                Reset filters
              </button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* List */}
      <div className="overflow-hidden rounded-xl border bg-card divide-y">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            No exercises match your current filters.
          </div>
        ) : (
          filtered.slice(0, limit).map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => setSelected(ex)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/70 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium">{ex.name}</span>
                  {ex.isCustom && <Badge variant="default">Custom</Badge>}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  <Badge variant="outline">{formatTaxonomyLabel(ex.equipment)}</Badge>
                  <Badge variant="secondary">{formatTaxonomyLabel(ex.category)}</Badge>
                  {ex.primaryMuscles.slice(0, 2).map((m) => (
                    <Badge key={m} variant="secondary">
                      {formatTaxonomyLabel(m)}
                    </Badge>
                  ))}
                  {ex.isUnilateral && <Badge variant="warning">Unilateral</Badge>}
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          ))
        )}
      </div>

      {filtered.length > limit && (
        <Button
          variant="outline"
          className="w-full"
          onClick={() => setLimit((prev) => prev + 40)}
        >
          Load more ({filtered.length - limit} remaining)
        </Button>
      )}

      <ExerciseDetailDialog
        exercise={selected}
        open={Boolean(selected)}
        showImages={settings.showExerciseImages}
        onClose={() => setSelected(null)}
        onEditCustom={(ex) => {
          setSelected(null);
          setEditingCustom(ex);
          setCustomOpen(true);
        }}
        onDeleteCustom={handleDeleteCustom}
      />

      <CustomExerciseDialog
        open={customOpen}
        editing={editingCustom}
        onClose={() => setCustomOpen(false)}
        onSave={handleSaveCustom}
      />
    </div>
  );
}
