import * as React from "react";

export interface StateMessageProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  className = "",
}: StateMessageProps) {
  return (
    <div
      role="status"
      className={[
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#E2E8F0] bg-white/70 px-6 py-10 text-center",
        "dark:border-slate-700 dark:bg-slate-900/60",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div
        className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F0F6FF] text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400"
        aria-hidden="true"
      >
        {icon ?? (
          <svg
            className="h-6 w-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M20 13V7a2 2 0 00-2-2H6a2 2 0 00-2 2v6m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-3.5a2.5 2.5 0 01-5 0H4"
            />
          </svg>
        )}
      </div>
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
        {title}
      </h3>
      <p className="mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title,
  description,
  action,
  icon,
  className = "",
}: StateMessageProps) {
  return (
    <div
      role="alert"
      className={[
        "flex flex-col items-center justify-center rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-6 py-10 text-center",
        "dark:border-red-800/60 dark:bg-red-950/40",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div
        className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#DC2626] shadow-xs dark:bg-red-950 dark:text-red-400"
        aria-hidden="true"
      >
        {icon ?? (
          <svg
            className="h-6 w-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
            />
          </svg>
        )}
      </div>
      <h3 className="text-base font-semibold text-[#991B1B] dark:text-red-200">
        {title}
      </h3>
      <p className="mt-1 max-w-md text-sm text-[#7F1D1D] dark:text-red-300">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
