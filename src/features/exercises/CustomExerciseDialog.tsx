import * as React from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/form";
import type {
  Difficulty,
  Exercise,
  ExerciseCategory,
  ForceType,
  Mechanic,
} from "@/db/schema";
import type { CustomExerciseInput } from "@/db/repositories/customExercises";
import {
  BODY_PART_OPTIONS,
  CATEGORY_OPTIONS,
  DIFFICULTY_OPTIONS,
  formatTaxonomyLabel,
} from "./labels";

interface CustomExerciseDialogProps {
  open: boolean;
  editing: Exercise | null;
  onClose: () => void;
  onSave: (data: CustomExerciseInput, editingId?: string) => Promise<void>;
}

function splitLines(text: string): string[] {
  return text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitCsv(text: string): string[] {
  return text
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function CustomExerciseDialog({
  open,
  editing,
  onClose,
  onSave,
}: CustomExerciseDialogProps) {
  const [name, setName] = React.useState("");
  const [aliases, setAliases] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState<ExerciseCategory>("strength");
  const [bodyPart, setBodyPart] = React.useState("chest");
  const [equipment, setEquipment] = React.useState("");
  const [difficulty, setDifficulty] = React.useState<Difficulty>("intermediate");
  const [mechanic, setMechanic] = React.useState<Mechanic>("compound");
  const [forceType, setForceType] = React.useState<ForceType>("push");
  const [primaryMuscles, setPrimaryMuscles] = React.useState("");
  const [secondaryMuscles, setSecondaryMuscles] = React.useState("");
  const [instructions, setInstructions] = React.useState("");
  const [isUnilateral, setIsUnilateral] = React.useState(false);
  const [isBodyweight, setIsBodyweight] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    if (editing) {
      setName(editing.name);
      setAliases(editing.aliases.join(", "));
      setDescription(editing.description);
      setCategory(editing.category);
      setBodyPart(editing.bodyPart);
      setEquipment(editing.equipment ?? "");
      setDifficulty(editing.difficulty);
      setMechanic(editing.mechanic);
      setForceType(editing.forceType);
      setPrimaryMuscles(editing.primaryMuscles.join(", "));
      setSecondaryMuscles(editing.secondaryMuscles.join(", "));
      setInstructions(editing.instructions.join("\n"));
      setIsUnilateral(editing.isUnilateral);
      setIsBodyweight(editing.isBodyweight);
    } else {
      setName("");
      setAliases("");
      setDescription("");
      setCategory("strength");
      setBodyPart("chest");
      setEquipment("");
      setDifficulty("intermediate");
      setMechanic("compound");
      setForceType("push");
      setPrimaryMuscles("");
      setSecondaryMuscles("");
      setInstructions("");
      setIsUnilateral(false);
      setIsBodyweight(false);
    }
  }, [open, editing]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Exercise name is required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const normalizedEq = equipment
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "_");
      const data: CustomExerciseInput = {
        name: name.trim(),
        aliases: splitCsv(aliases),
        description: description.trim(),
        category,
        bodyPart,
        equipment: isBodyweight && !normalizedEq ? null : normalizedEq || null,
        difficulty,
        mechanic,
        forceType,
        primaryMuscles: splitCsv(primaryMuscles).map((m) =>
          m.toLowerCase().replace(/\s+/g, "_")
        ),
        secondaryMuscles: splitCsv(secondaryMuscles).map((m) =>
          m.toLowerCase().replace(/\s+/g, "_")
        ),
        goals: [],
        tags: ["custom"],
        isUnilateral,
        isBodyweight,
        instructions: splitLines(instructions),
        tips: [],
        met: null,
        variationGroup: null,
        images: null,
      };
      await onSave(data, editing?.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save exercise.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? "Edit Custom Exercise" : "New Custom Exercise"}
      description="Stored privately in your local browser database."
      maxWidthClass="max-w-lg"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="custom-exercise-form" disabled={saving}>
            {saving ? "Saving..." : editing ? "Save Changes" : "Create Exercise"}
          </Button>
        </>
      }
    >
      <form id="custom-exercise-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="ce-name">Name *</Label>
          <Input
            id="ce-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Cable Chest Press (Single Arm)"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ce-aliases">Aliases (comma separated)</Label>
          <Input
            id="ce-aliases"
            value={aliases}
            onChange={(e) => setAliases(e.target.value)}
            placeholder="e.g. SA cable press, one-arm press"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="ce-cat">Category</Label>
            <Select
              id="ce-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExerciseCategory)}
            >
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ce-bp">Body part</Label>
            <Select
              id="ce-bp"
              value={bodyPart}
              onChange={(e) => setBodyPart(e.target.value)}
            >
              {BODY_PART_OPTIONS.map((bp) => (
                <option key={bp} value={bp}>
                  {formatTaxonomyLabel(bp)}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="ce-eq">Equipment (leave empty for bodyweight)</Label>
            <Input
              id="ce-eq"
              value={equipment}
              onChange={(e) => setEquipment(e.target.value)}
              placeholder="e.g. cable, dumbbell"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ce-diff">Difficulty</Label>
            <Select
              id="ce-diff"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as Difficulty)}
            >
              {DIFFICULTY_OPTIONS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="ce-mech">Mechanic</Label>
            <Select
              id="ce-mech"
              value={mechanic}
              onChange={(e) => setMechanic(e.target.value as Mechanic)}
            >
              <option value="compound">Compound</option>
              <option value="isolation">Isolation</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ce-force">Force type</Label>
            <Select
              id="ce-force"
              value={forceType}
              onChange={(e) => setForceType(e.target.value as ForceType)}
            >
              <option value="push">Push</option>
              <option value="pull">Pull</option>
              <option value="dynamic">Dynamic</option>
              <option value="static">Static</option>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 pt-1">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isUnilateral}
              onChange={(e) => setIsUnilateral(e.target.checked)}
              className="h-4 w-4 rounded accent-primary"
            />
            Unilateral (one side at a time)
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isBodyweight}
              onChange={(e) => setIsBodyweight(e.target.checked)}
              className="h-4 w-4 rounded accent-primary"
            />
            Bodyweight
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ce-pm">Primary muscles (comma separated)</Label>
            <Input
              id="ce-pm"
              value={primaryMuscles}
              onChange={(e) => setPrimaryMuscles(e.target.value)}
              placeholder="e.g. pectoralis major"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ce-sm">Secondary muscles</Label>
            <Input
              id="ce-sm"
              value={secondaryMuscles}
              onChange={(e) => setSecondaryMuscles(e.target.value)}
              placeholder="e.g. triceps, anterior deltoid"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ce-desc">Description</Label>
          <Textarea
            id="ce-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief description of the exercise..."
            className="min-h-[68px]"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ce-inst">Instructions (one step per line)</Label>
          <Textarea
            id="ce-inst"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder={"Set the pulley to chest height.\nPress forward under control."}
          />
        </div>
      </form>
    </Modal>
  );
}
