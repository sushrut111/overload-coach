import * as React from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getRepDbImageUrl } from "@/data/exercise-catalogue";
import type { Exercise } from "@/db/schema";
import { formatTaxonomyLabel } from "./labels";

interface ExerciseDetailDialogProps {
  exercise: Exercise | null;
  open: boolean;
  showImages: boolean;
  onClose: () => void;
  onEditCustom?: (exercise: Exercise) => void;
  onDeleteCustom?: (exercise: Exercise) => void;
}

export function ExerciseDetailDialog({
  exercise,
  open,
  showImages,
  onClose,
  onEditCustom,
  onDeleteCustom,
}: ExerciseDetailDialogProps) {
  const [imgFailed, setImgFailed] = React.useState(false);

  React.useEffect(() => {
    setImgFailed(false);
  }, [exercise?.id]);

  if (!exercise) return null;

  const startUrl = getRepDbImageUrl(exercise.images?.start);
  const peakUrl = getRepDbImageUrl(exercise.images?.peak);
  const mainUrl = getRepDbImageUrl(exercise.images?.main);
  const hasImages = Boolean(showImages && !imgFailed && (mainUrl || startUrl || peakUrl));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={exercise.name}
      description={
        exercise.aliases.length > 0 ? `Also known as: ${exercise.aliases.join(", ")}` : undefined
      }
      maxWidthClass="max-w-xl"
      footer={
        <>
          {exercise.isCustom && onDeleteCustom && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => onDeleteCustom(exercise)}
              className="mr-auto"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          )}
          {exercise.isCustom && onEditCustom && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onEditCustom(exercise)}
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
          )}
          <Button type="button" onClick={onClose} size="sm">
            Done
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {hasImages && (
          <div className="grid grid-cols-2 gap-3">
            {mainUrl ? (
              <div className="col-span-2 overflow-hidden rounded-xl border bg-muted/40">
                <img
                  src={mainUrl}
                  alt={exercise.name}
                  loading="lazy"
                  onError={() => setImgFailed(true)}
                  className="mx-auto max-h-56 object-contain"
                />
              </div>
            ) : (
              <>
                {startUrl && (
                  <figure className="overflow-hidden rounded-xl border bg-muted/40">
                    <img
                      src={startUrl}
                      alt={`${exercise.name} start position`}
                      loading="lazy"
                      onError={() => setImgFailed(true)}
                      className="aspect-square w-full object-contain"
                    />
                    <figcaption className="border-t py-1 text-center text-[11px] text-muted-foreground">
                      Start
                    </figcaption>
                  </figure>
                )}
                {peakUrl && (
                  <figure className="overflow-hidden rounded-xl border bg-muted/40">
                    <img
                      src={peakUrl}
                      alt={`${exercise.name} peak position`}
                      loading="lazy"
                      onError={() => setImgFailed(true)}
                      className="aspect-square w-full object-contain"
                    />
                    <figcaption className="border-t py-1 text-center text-[11px] text-muted-foreground">
                      Peak
                    </figcaption>
                  </figure>
                )}
              </>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {exercise.isCustom && <Badge variant="default">Custom</Badge>}
          <Badge variant="outline">{formatTaxonomyLabel(exercise.category)}</Badge>
          <Badge variant="outline">{formatTaxonomyLabel(exercise.equipment)}</Badge>
          <Badge variant="outline">{formatTaxonomyLabel(exercise.difficulty)}</Badge>
          <Badge variant="outline">{formatTaxonomyLabel(exercise.mechanic)}</Badge>
          <Badge variant="outline">{formatTaxonomyLabel(exercise.forceType)}</Badge>
          {exercise.isUnilateral && <Badge variant="warning">Unilateral</Badge>}
          {exercise.isBodyweight && <Badge variant="success">Bodyweight</Badge>}
        </div>

        {exercise.description && (
          <p className="text-sm leading-relaxed text-foreground/90">
            {exercise.description}
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 rounded-xl border bg-muted/30 p-3.5 sm:grid-cols-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Primary muscles
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {exercise.primaryMuscles.length > 0 ? (
                exercise.primaryMuscles.map((m) => (
                  <Badge key={m} variant="default">
                    {formatTaxonomyLabel(m)}
                  </Badge>
                ))
              ) : (
                <span className="text-xs text-muted-foreground">—</span>
              )}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Secondary muscles
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {exercise.secondaryMuscles.length > 0 ? (
                exercise.secondaryMuscles.map((m) => (
                  <Badge key={m} variant="secondary">
                    {formatTaxonomyLabel(m)}
                  </Badge>
                ))
              ) : (
                <span className="text-xs text-muted-foreground">None</span>
              )}
            </div>
          </div>
        </div>

        {exercise.instructions.length > 0 && (
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Instructions
            </h4>
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed">
              {exercise.instructions.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>
        )}

        {exercise.tips.length > 0 && (
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Tips
            </h4>
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
              {exercise.tips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          </div>
        )}

        {!exercise.isCustom && (
          <p className="border-t pt-3 text-[11px] text-muted-foreground">
            Exercise data by{" "}
            <a
              href="https://repdb.co"
              target="_blank"
              rel="noreferrer nofollow"
              className="underline hover:text-foreground"
            >
              RepDB (repdb.co)
            </a>
          </p>
        )}
      </div>
    </Modal>
  );
}
