import type { ReactNode } from "react";
import { CheckCircle2, CircleAlert, CircleDashed } from "lucide-react";

interface StatusBadgeProps {
  tone: "neutral" | "success" | "warning";
  children: ReactNode;
}

const toneClass = {
  neutral: "border-slate-200 bg-slate-50 text-slate-600",
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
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
