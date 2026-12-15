import * as React from "react";

export type CardAccentColor = "blue" | "amber" | "purple" | "emerald";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  accentColor?: CardAccentColor;
}

const ACCENT_CLASSES: Record<CardAccentColor, string> = {
  blue: "border-t-[3px] border-t-[#2563EB] bg-[#F0F6FF]/60 dark:bg-blue-950/20 dark:border-t-blue-500",
  amber:
    "border-t-[3px] border-t-[#D97706] bg-[#FFFBEB]/60 dark:bg-amber-950/20 dark:border-t-amber-500",
  purple:
    "border-t-[3px] border-t-[#7C3AED] bg-[#F5F3FF]/60 dark:bg-violet-950/20 dark:border-t-violet-500",
  emerald:
    "border-t-[3px] border-t-[#059669] bg-[#ECFDF5]/60 dark:bg-emerald-950/20 dark:border-t-emerald-500",
};

export function Card({
  accentColor,
  className = "",
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={[
        "rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_8px_24px_rgba(15,23,42,0.04)]",
        "dark:border-slate-700 dark:bg-slate-900 dark:shadow-none",
        accentColor ? ACCENT_CLASSES[accentColor] : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className = "",
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={["flex flex-col gap-1 px-5 pt-5 pb-3 sm:px-6", className]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardTitle({
  className = "",
  children,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={[
        "text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </h2>
  );
}

export function CardDescription({
  className = "",
  children,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={["text-sm text-slate-600 dark:text-slate-400", className]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </p>
  );
}

export function CardContent({
  className = "",
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={["px-5 pb-5 sm:px-6", className].filter(Boolean).join(" ")}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardFooter({
  className = "",
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={[
        "flex flex-wrap items-center gap-3 border-t border-slate-100 px-5 py-4 sm:px-6 dark:border-slate-800",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </div>
  );
}
