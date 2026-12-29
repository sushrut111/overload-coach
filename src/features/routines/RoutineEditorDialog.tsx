import * as React from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/form";
import { InfoTip } from "@/components/ui/info-tip";
import { ExercisePickerModal } from "@/components/ExercisePickerModal";
import type { Exercise } from "@/db/schema";
import type {
  RoutineExerciseInput,
  RoutineWithExercises,
  SaveRoutineInput,
} from "@/db/repositories/routines";
import { createId } from "@/lib/utils";

interface RoutineEditorDialogProps {
  open: boolean;
  editing: RoutineWithExercises | null;
  exercises: Exercise[];
  exerciseMap: Map<string, Exercise>;
  defaultRestSeconds: number;
  defaultIncrement: number;
  unit: string;
  onClose: () => void;
  onSave: (input: SaveRoutineInput) => Promise<void>;
}

export function RoutineEditorDialog({
  open,
  editing,
  exercises,
  exerciseMap,
  defaultRestSeconds,
  defaultIncrement,
  unit,
  onClose,
  onSave,
}: RoutineEditorDialogProps) {
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [items, setItems] = React.useState<(RoutineExerciseInput & { _key: string })[]>([]);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    if (editing) {
      setName(editing.routine.name);
      setDescription(editing.routine.description);
      setItems(
        editing.exercises.map((e) => ({
          _key: e.id,
          id: e.id,
          exerciseId: e.exerciseId,
          targetSets: e.targetSets,
          repRangeMin: e.repRangeMin,
          repRangeMax: e.repRangeMax,
          targetRir: e.targetRir,
          weightIncrement: e.weightIncrement,
          restSeconds: e.restSeconds,
          notes: e.notes,
        }))
      );
    } else {
      setName("");
      setDescription("");
      setItems([]);
    }
  }, [open, editing]);

  const handleAddExercise = (ex: Exercise) => {
    setItems((prev) => [
      ...prev,
      {
        _key: createId("re"),
        exerciseId: ex.id,
        targetSets: 3,
        repRangeMin: 8,
        repRangeMax: 12,
        targetRir: 2,
        weightIncrement: defaultIncrement,
        restSeconds: defaultRestSeconds,
        notes: "",
      },
    ]);
  };

  const updateItem = (idx: number, patch: Partial<RoutineExerciseInput>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    setItems((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Routine name is required.");
      return;
    }
    if (items.length === 0) {
      setError("Add at least one exercise to the routine.");
      return;
    }
    for (const item of items) {
      if (item.repRangeMin > item.repRangeMax) {
        setError("Minimum reps cannot exceed maximum reps.");
        return;
      }
      if (item.weightIncrement <= 0) {
        setError("Weight increment must be greater than 0.");
        return;
      }
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        id: editing?.routine.id,
        name: name.trim(),
        description: description.trim(),
        exercises: items.map(({ _key: _omit, ...rest }) => rest),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save routine.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={editing ? "Edit Routine" : "New Routine"}
        description="Configure target sets, rep ranges, and progression increments."
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form="routine-editor-form" disabled={saving}>
              {saving ? "Saving..." : editing ? "Save Routine" : "Create Routine"}
            </Button>
          </>
        }
      >
        <form id="routine-editor-form" onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="rt-name">Routine name *</Label>
            <Input
              id="rt-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Upper Body A"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rt-desc">Notes / description</Label>
            <Textarea
              id="rt-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional focus notes..."
              className="min-h-[60px]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Exercises ({items.length})</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPickerOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Add exercise
              </Button>
            </div>

            {items.length === 0 ? (
              <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                No exercises added yet. Tap &ldquo;Add exercise&rdquo; to build this
                routine.
              </div>
            ) : (
              <div className="space-y-3">
                {items.map((item, idx) => {
                  const meta = exerciseMap.get(item.exerciseId);
                  return (
                    <div
                      key={item._key}
                      className="rounded-xl border bg-muted/25 p-3 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 font-medium text-sm truncate">
                          <span className="mr-1.5 text-muted-foreground tabular-nums">
                            {idx + 1}.
                          </span>
                          {meta?.name ?? item.exerciseId}
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={idx === 0}
                            onClick={() => moveItem(idx, -1)}
                            aria-label="Move up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={idx === items.length - 1}
                            onClick={() => moveItem(idx, 1)}
                            aria-label="Move down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => removeItem(idx)}
                            aria-label="Remove exercise"
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                        <div className="space-y-1">
                          <Label className="text-[10px]">Sets</Label>
                          <Input
                            type="number"
                            min={1}
                            max={30}
                            value={item.targetSets}
                            onChange={(e) =>
                              updateItem(idx, {
                                targetSets: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="h-9 px-2 tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">Min reps</Label>
                          <Input
                            type="number"
                            min={1}
                            max={200}
                            value={item.repRangeMin}
                            onChange={(e) =>
                              updateItem(idx, {
                                repRangeMin: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="h-9 px-2 tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">Max reps</Label>
                          <Input
                            type="number"
                            min={1}
                            max={200}
                            value={item.repRangeMax}
                            onChange={(e) =>
                              updateItem(idx, {
                                repRangeMax: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="h-9 px-2 tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center gap-1">
                            <Label className="text-[10px]">Target RIR</Label>
                            <InfoTip
                              label="Explain Target RIR"
                              title="Target RIR"
                              align="center"
                            >
                              Reps in reserve you want left at the end of each working
                              set (e.g. 2 means stopping ~2 reps shy of failure). The
                              engine waits until you hit top reps near this RIR before
                              increasing load.
                            </InfoTip>
                          </div>
                          <Input
                            type="number"
                            min={0}
                            max={10}
                            step={0.5}
                            value={item.targetRir ?? ""}
                            placeholder="—"
                            onChange={(e) =>
                              updateItem(idx, {
                                targetRir:
                                  e.target.value === "" ? null : Number(e.target.value),
                              })
                            }
                            className="h-9 px-2 tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center gap-1">
                            <Label className="text-[10px]">Step ({unit})</Label>
                            <InfoTip
                              label="Explain weight step"
                              title="Between-session step"
                              align="right"
                            >
                              Weight added to the exercise next session once all working
                              sets reach Max reps (not added between sets). Example: 2.5
                              kg for barbells, 2 kg for dumbbells.
                            </InfoTip>
                          </div>
                          <Input
                            type="number"
                            min={0.25}
                            step={0.25}
                            value={item.weightIncrement}
                            onChange={(e) =>
                              updateItem(idx, {
                                weightIncrement: Math.max(
                                  0.25,
                                  Number(e.target.value) || 0.25
                                ),
                              })
                            }
                            className="h-9 px-2 tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">Rest (s)</Label>
                          <Input
                            type="number"
                            min={0}
                            step={15}
                            value={item.restSeconds}
                            onChange={(e) =>
                              updateItem(idx, {
                                restSeconds: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="h-9 px-2 tabular-nums"
                          />
                        </div>
                      </div>

                      <Input
                        value={item.notes}
                        onChange={(e) => updateItem(idx, { notes: e.target.value })}
                        placeholder="Optional exercise cues or notes..."
                        className="h-8 text-xs"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </form>
      </Modal>

      <ExercisePickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        exercises={exercises}
        onSelect={handleAddExercise}
        title="Add Exercise to Routine"
      />
    </>
  );
}
