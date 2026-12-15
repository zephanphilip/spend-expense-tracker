import { CloudAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/services/errors";
import { cn } from "@/lib/utils";

interface ErrorStateProps {
  error: unknown;
  title?: string;
  onRetry?: () => void;
  className?: string;
}

/** A short machine code (e.g. "permission-denied") so a screenshot is enough to diagnose. */
function errorCode(error: unknown): string | null {
  return error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : null;
}

export function ErrorState({ error, title = "Couldn't load this", onRetry, className }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center gap-3 rounded-2xl border border-destructive/20 bg-destructive/5 px-6 py-10 text-center",
        className,
      )}
    >
      <CloudAlert className="size-6 text-destructive" aria-hidden />
      <div className="space-y-1">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{getErrorMessage(error)}</p>
        {errorCode(error) ? <p className="text-[11px] text-muted-foreground/80">Error code: {errorCode(error)}</p> : null}
      </div>
      {onRetry ? (
        <Button variant="outline" size="lg" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
