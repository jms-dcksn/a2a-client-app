import type { ReactNode } from "react";
import { CheckCircle2, CircleAlert, CircleDashed } from "lucide-react";

interface StatusBadgeProps {
  tone: "neutral" | "success" | "warning";
  children: ReactNode;
}

const toneClass = {
  neutral: "border bg-muted/40 text-muted-foreground",
  success: "border-emerald-300 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300",
  warning: "border-amber-300 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-amber-800",
};

export function StatusBadge({ tone, children }: StatusBadgeProps) {
  const Icon = tone === "success" ? CheckCircle2 : tone === "warning" ? CircleAlert : CircleDashed;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${toneClass[tone]}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {children}
    </span>
  );
}
