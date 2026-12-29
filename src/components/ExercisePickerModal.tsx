import * as React from "react";
import { Plus, Search } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Input, Select } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Exercise, ExerciseCategory } from "@/db/schema";
import {
  filterExercises,
  getAvailableEquipment,
  getAvailableMuscles,
} from "@/features/exercises/catalogue";
import { CATEGORY_OPTIONS, formatTaxonomyLabel } from "@/features/exercises/labels";

interface ExercisePickerModalProps {
  open: boolean;
  onClose: () => void;
  exercises: Exercise[];
  onSelect: (exercise: Exercise) => void;
  title?: string;
}

export function ExercisePickerModal({
  open,
  onClose,
  exercises,
  onSelect,
  title = "Add Exercise",
}: ExercisePickerModalProps) {
  const [query, setQuery] = React.useState("");
  const [muscle, setMuscle] = React.useState("all");
  const [equipment, setEquipment] = React.useState("all");
  const [category, setCategory] = React.useState<ExerciseCategory | "all">("all");
  const [limit, setLimit] = React.useState(40);

  const muscles = React.useMemo(() => getAvailableMuscles(exercises), [exercises]);
  const equipmentList = React.useMemo(
    () => getAvailableEquipment(exercises),
    [exercises]
  );

  const filtered = React.useMemo(
    () => filterExercises(exercises, { query, muscle, equipment, category }),
    [exercises, query, muscle, equipment, category]
  );

  React.useEffect(() => {
    setLimit(40);
  }, [query, muscle, equipment, category]);

  const visible = filtered.slice(0, limit);

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidthClass="max-w-xl">
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, muscle, equipment..."
            className="pl-9"
            autoFocus
          />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Select value={muscle} onChange={(e) => setMuscle(e.target.value)}>
            <option value="all">All muscles</option>
            {muscles.map((m) => (
              <option key={m} value={m}>
                {formatTaxonomyLabel(m)}
              </option>
            ))}
          </Select>

          <Select value={equipment} onChange={(e) => setEquipment(e.target.value)}>
            <option value="all">All equipment</option>
            <option value="__bodyweight__">Bodyweight</option>
            {equipmentList.map((eq) => (
              <option key={eq} value={eq}>
                {formatTaxonomyLabel(eq)}
              </option>
            ))}
          </Select>

          <Select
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
        </div>

        <div className="text-xs text-muted-foreground">
          {filtered.length} exercise{filtered.length === 1 ? "" : "s"} found
        </div>

        <div className="divide-y rounded-lg border">
          {visible.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              No exercises match your filters.
            </div>
          ) : (
            visible.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => {
                  onSelect(ex);
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors hover:bg-accent"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{ex.name}</span>
                    {ex.isCustom && <Badge variant="default">Custom</Badge>}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge variant="outline">
                      {formatTaxonomyLabel(ex.equipment)}
                    </Badge>
                    {ex.primaryMuscles.slice(0, 2).map((m) => (
                      <Badge key={m} variant="secondary">
                        {formatTaxonomyLabel(m)}
                      </Badge>
                    ))}
                  </div>
                </div>
                <Plus className="h-4 w-4 shrink-0 text-primary" />
              </button>
            ))
          )}
        </div>

        {filtered.length > limit && (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => setLimit((prev) => prev + 40)}
          >
            Show more ({filtered.length - limit} remaining)
          </Button>
        )}
      </div>
    </Modal>
  );
}
