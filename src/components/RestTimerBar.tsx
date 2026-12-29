import { Minus, Plus, RotateCcw, Timer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatTimerClock } from "@/lib/utils";

interface RestTimerBarProps {
  remainingSeconds: number | null;
  totalSeconds: number;
  onAdjust: (delta: number) => void;
  onRestart: () => void;
  onDismiss: () => void;
}

export function RestTimerBar({
  remainingSeconds,
  totalSeconds,
  onAdjust,
  onRestart,
  onDismiss,
}: RestTimerBarProps) {
  if (remainingSeconds === null) return null;
  const done = remainingSeconds <= 0;
  const pct =
    totalSeconds > 0
      ? Math.min(100, Math.max(0, (remainingSeconds / totalSeconds) * 100))
      : 0;

  return (
    <div
      className="fixed right-3 bottom-20 left-3 z-40 mx-auto max-w-md overflow-hidden rounded-xl border bg-card shadow-xl lg:right-6 lg:bottom-6 lg:left-auto lg:w-80"
      role="status"
      aria-live="polite"
    >
      <div className="h-1 w-full bg-muted">
        <div
          className={`h-full transition-all duration-300 ${done ? "bg-success" : "bg-primary"}`}
          style={{ width: `${done ? 100 : pct}%` }}
        />
      </div>
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-lg ${
              done ? "bg-success/15 text-success" : "bg-primary/12 text-primary"
            }`}
          >
            <Timer className="h-4 w-4" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-muted-foreground">
              {done ? "Rest complete" : "Rest timer"}
            </div>
            <div className="tabular-nums text-base font-bold leading-tight">
              {done ? "Go!" : formatTimerClock(remainingSeconds)}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => onAdjust(-15)}
            aria-label="Subtract 15 seconds"
          >
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => onAdjust(15)}
            aria-label="Add 15 seconds"
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onRestart}
            aria-label="Restart timer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onDismiss}
            aria-label="Dismiss timer"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
