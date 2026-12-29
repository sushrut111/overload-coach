import { useRegisterSW } from "virtual:pwa-register/react";
import { RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;

  return (
    <div
      className="fixed top-3 right-3 left-3 z-50 mx-auto max-w-md rounded-xl border border-primary/40 bg-card p-3.5 shadow-xl lg:top-4 lg:right-6 lg:left-auto lg:w-96"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold">Update available</div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            A newer version of Overload Coach is ready. Reload when you finish your set.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          aria-label="Dismiss update notification"
          className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground shrink-0 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-3 flex items-center justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setNeedRefresh(false)}
        >
          Later
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => updateServiceWorker(true)}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Reload
        </Button>
      </div>
    </div>
  );
}
