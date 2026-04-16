import type { ComponentPropsWithoutRef } from "react";

import { cn } from "~/lib/utils";

interface ProgressProps extends ComponentPropsWithoutRef<"div"> {
  value?: number;
}

function Progress({ className, value = 0, ...props }: ProgressProps) {
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className={cn("relative overflow-hidden rounded-full bg-muted h-1.5 w-full", className)}
      {...props}
    >
      <div
        className="h-full bg-primary transition-all duration-300 ease-in-out"
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}

export { Progress };
