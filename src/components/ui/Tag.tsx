import * as React from "react";

export type TagVariant =
  | "WAITING"
  | "WITH_DOCTOR"
  | "COMPLETED"
  | "info"
  | "neutral"
  | "danger";

export interface TagProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: TagVariant;
}

const VARIANT_CONFIG: Record<
  TagVariant,
  { classes: string; dotClass: string; defaultLabel?: string }
> = {
  WAITING: {
    classes:
      "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A] dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60",
    dotClass: "bg-[#D97706] dark:bg-amber-400",
    defaultLabel: "Waiting",
  },
  WITH_DOCTOR: {
    classes:
      "bg-[#F5F3FF] text-[#5B21B6] border-[#DDD6FE] dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800/60",
    dotClass: "bg-[#7C3AED] dark:bg-violet-400",
    defaultLabel: "With Doctor",
  },
  COMPLETED: {
    classes:
      "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0] dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60",
    dotClass: "bg-[#059669] dark:bg-emerald-400",
    defaultLabel: "Completed",
  },
  info: {
    classes:
      "bg-[#F0F6FF] text-[#1E40AF] border-[#BFDBFE] dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60",
    dotClass: "bg-[#2563EB] dark:bg-blue-400",
  },
  neutral: {
    classes:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    dotClass: "bg-slate-500 dark:bg-slate-400",
  },
  danger: {
    classes:
      "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA] dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/60",
    dotClass: "bg-[#DC2626] dark:bg-red-400",
  },
};

export function Tag({
  variant = "neutral",
  children,
  className = "",
  ...props
}: TagProps) {
  const config = VARIANT_CONFIG[variant];

  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        config.classes,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      <span
        className={["h-1.5 w-1.5 rounded-full shrink-0", config.dotClass].join(" ")}
        aria-hidden="true"
      />
      {children ?? config.defaultLabel}
    </span>
  );
}
