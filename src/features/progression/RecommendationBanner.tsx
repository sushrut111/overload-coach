import * as React from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  Edit3,
  Minus,
  PauseCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form";
import { InfoTip } from "@/components/ui/info-tip";
import {
  getStrategyLabel,
  type ProgressionInput,
  type ProgressionResult,
} from "@/features/progression";
import {
  overrideRecommendation,
  saveProgressionRecommendation,
} from "@/db/repositories/recommendations";
import type { WeightUnit } from "@/db/schema";
import { formatDuration, fromDisplayWeight, toDisplayWeight } from "@/lib/utils";

interface RecommendationBannerProps {
  input: ProgressionInput;
  result: ProgressionResult;
  displayUnit?: WeightUnit;
  workoutId?: string | null;
  onApplyWeight?: (storedWeight: number) => void;
  compact?: boolean;
}

const ACTION_META = {
  increase: {
    label: "Increase",
    badgeVariant: "success" as const,
    icon: ArrowUpRight,
    borderClass: "border-success/35 bg-success/5",
  },
  maintain: {
    label: "Maintain",
    badgeVariant: "default" as const,
    icon: Minus,
    borderClass: "border-primary/30 bg-primary/5",
  },
  reduce: {
    label: "Reduce",
    badgeVariant: "warning" as const,
    icon: ArrowDownRight,
    borderClass: "border-warning/40 bg-warning/10",
  },
  hold: {
    label: "Hold / Baseline",
    badgeVariant: "outline" as const,
    icon: PauseCircle,
    borderClass: "border-border bg-muted/30",
  },
};

const CONFIDENCE_LABELS = {
  high: "High confidence",
  medium: "Medium confidence",
  low: "Low confidence",
  insufficient_data: "Needs more data",
};

const CONFIDENCE_HELP = {
  high: "Based on 3+ recent completed sessions in the same unit with RIR logged on most working sets.",
  medium: "Based on 2+ recent completed sessions, though RIR may be partially missing or there are minor data warnings.",
  low: "Based on only 1 session or incomplete data (such as missing weights, reps, or RIR). Log more sessions for steadier guidance.",
  insufficient_data: "At least one completed session with working sets is required before generating a recommendation.",
};

const ACTION_HELP = {
  increase:
    "Applies to this exercise for your next session (all working sets move up together — not added per set).",
  maintain:
    "Keep the same working weight across sets next session and work toward the top of your rep range with clean RIR.",
  reduce:
    "A small reset (~5–10%) to clear fatigue after repeated sessions below your target rep range.",
  hold: "Establish a baseline session first before adjusting load.",
};

export function RecommendationBanner({
  input,
  result,
  displayUnit,
  workoutId = null,
  onApplyWeight,
  compact = false,
}: RecommendationBannerProps) {
  const activeUnit = displayUnit ?? result.unit;
  const shownWeight = toDisplayWeight(result.recommendedWeight, activeUnit, result.unit);

  const [expanded, setExpanded] = React.useState(!compact);
  const [savedId, setSavedId] = React.useState<string | null>(null);
  const [overrideOpen, setOverrideOpen] = React.useState(false);
  const [overrideWeightStr, setOverrideWeightStr] = React.useState(
    shownWeight !== null ? String(shownWeight) : ""
  );
  const [overrideNote, setOverrideNote] = React.useState("");
  const [overrideSaved, setOverrideSaved] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    setSavedId(null);
    setOverrideSaved(false);
    setOverrideOpen(false);
    setOverrideWeightStr(shownWeight !== null ? String(shownWeight) : "");
  }, [result.exerciseId, result.recommendedWeight, result.action, activeUnit]);

  const meta = ACTION_META[result.action];
  const Icon = meta.icon;

  const rirSuffix =
    result.recommendedTargetRir !== null
      ? ` · ~${result.recommendedTargetRir} RIR`
      : "";

  const targetSummary =
    result.recommendedDurationSeconds !== null
      ? `${formatDuration(result.recommendedDurationSeconds)}${rirSuffix}`
      : shownWeight !== null && result.recommendedRepMin !== null && result.recommendedRepMax !== null
        ? `${shownWeight} ${activeUnit} · ${result.recommendedRepMin}–${result.recommendedRepMax} reps${rirSuffix}`
        : result.recommendedRepMin !== null && result.recommendedRepMax !== null
          ? `${result.recommendedRepMin}–${result.recommendedRepMax} reps${rirSuffix}`
          : "No target yet";

  const handleSave = async () => {
    setBusy(true);
    try {
      const rec = await saveProgressionRecommendation(input, result, { workoutId });
      setSavedId(rec.id);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const recId =
        savedId ??
        (await saveProgressionRecommendation(input, result, { workoutId })).id;
      const trimmed = overrideWeightStr.trim();
      const parsedWeight = trimmed === "" ? null : Number(trimmed);
      const storedOverride =
        parsedWeight !== null && Number.isFinite(parsedWeight) && parsedWeight >= 0
          ? fromDisplayWeight(parsedWeight, activeUnit, result.unit)
          : null;
      await overrideRecommendation(recId, {
        overrideWeight: storedOverride,
        overrideNote,
      });
      setSavedId(recId);
      setOverrideSaved(true);
      setOverrideOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`rounded-xl border p-3 ${meta.borderClass} space-y-2`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={meta.badgeVariant} className="gap-1">
              <Icon className="h-3 w-3" />
              {meta.label}
            </Badge>
            <InfoTip
              label={`About ${meta.label.toLowerCase()} recommendation`}
              title={`${meta.label} — next session`}
              align="left"
            >
              {ACTION_HELP[result.action]}
            </InfoTip>
            <span className="text-xs font-semibold tabular-nums">{targetSummary}</span>
            <span className="inline-flex items-center gap-1">
              <Badge variant="outline" className="text-[10px]">
                {CONFIDENCE_LABELS[result.confidence]}
              </Badge>
              <InfoTip
                label="About recommendation confidence"
                title={CONFIDENCE_LABELS[result.confidence]}
                align="right"
              >
                {CONFIDENCE_HELP[result.confidence]}
              </InfoTip>
            </span>
            {overrideSaved && (
              <Badge variant="warning" className="text-[10px]">
                Overridden
              </Badge>
            )}
          </div>
          <p className="text-xs leading-relaxed text-foreground/90">{result.reasoning}</p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="rounded p-1 text-muted-foreground hover:bg-background/60 hover:text-foreground shrink-0 cursor-pointer"
          aria-label={expanded ? "Hide progression details" : "Show progression details"}
        >
          {expanded ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="space-y-2.5 border-t border-border/60 pt-2.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span>{getStrategyLabel(result.strategy)}</span>
            <span>·</span>
            <span className="tabular-nums">
              {result.evidence.sessionsAnalyzed} session
              {result.evidence.sessionsAnalyzed === 1 ? "" : "s"} analyzed
            </span>
            {result.trend !== "insufficient_data" && (
              <>
                <span>·</span>
                <span className="capitalize">Trend: {result.trend}</span>
              </>
            )}
          </div>

          {result.evidence.plateauDetected && (
            <div className="flex items-start gap-1.5 rounded-lg bg-warning/15 px-2.5 py-1.5 text-[11px] text-warning-foreground dark:text-warning">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>
                Flat performance across the last {result.evidence.plateauSessions}{" "}
                sessions.
              </span>
            </div>
          )}

          {result.details.length > 0 && (
            <ul className="list-disc space-y-1 pl-4 text-[11px] text-muted-foreground">
              {result.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {onApplyWeight && result.recommendedWeight !== null && shownWeight !== null && (
              <Button
                type="button"
                size="sm"
                variant="default"
                onClick={() => onApplyWeight(result.recommendedWeight!)}
              >
                Apply {shownWeight} {activeUnit}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || Boolean(savedId)}
              onClick={handleSave}
            >
              <BookmarkCheck className="h-3.5 w-3.5" />
              {savedId ? "Saved" : "Save Recommendation"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setOverrideOpen((v) => !v)}
            >
              <Edit3 className="h-3.5 w-3.5" />
              Override
            </Button>
          </div>

          {overrideOpen && (
            <form
              onSubmit={handleSaveOverride}
              className="space-y-2 rounded-lg border bg-background/80 p-3"
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-[10px]">
                    Override weight ({activeUnit})
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    step="any"
                    value={overrideWeightStr}
                    onChange={(e) => setOverrideWeightStr(e.target.value)}
                    className="h-8 text-xs tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px]">Reason / note</Label>
                  <Input
                    value={overrideNote}
                    onChange={(e) => setOverrideNote(e.target.value)}
                    placeholder="e.g. shoulder felt tight today"
                    className="h-8 text-xs"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button type="submit" size="sm" disabled={busy}>
                  Save Override
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setOverrideOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
