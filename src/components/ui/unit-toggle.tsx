import { cn } from "@/lib/utils";
import type { WeightUnit } from "@/db/schema";

interface UnitToggleProps {
  value: WeightUnit;
  onChange: (next: WeightUnit) => void;
  size?: "sm" | "xs";
  className?: string;
  label?: string;
}

export function UnitToggle({
  value,
  onChange,
  size = "xs",
  className,
  label = "Weight unit",
}: UnitToggleProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "inline-flex items-center rounded-md border bg-muted/50 p-0.5 shrink-0",
        className
      )}
    >
      {(["kg", "lb"] as const).map((unit) => (
        <button
          key={unit}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (unit !== value) onChange(unit);
          }}
          aria-pressed={value === unit}
          className={cn(
            "rounded font-semibold transition-colors cursor-pointer",
            size === "xs" ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs",
            value === unit
              ? "bg-background text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {unit}
        </button>
      ))}
    </div>
  );
}
