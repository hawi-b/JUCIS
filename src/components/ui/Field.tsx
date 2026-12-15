import * as React from "react";

export interface FieldProps {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children?: React.ReactNode;
  className?: string;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required = false,
  children,
  className = "",
}: FieldProps) {
  const hintId = hint ? `${htmlFor}-hint` : undefined;
  const errorId = error ? `${htmlFor}-error` : undefined;

  return (
    <div className={["flex flex-col gap-1.5", className].filter(Boolean).join(" ")}>
      <label
        htmlFor={htmlFor}
        className="text-sm font-medium text-slate-800 dark:text-slate-200"
      >
        {label}
        {required ? (
          <span className="ml-1 text-[#DC2626] dark:text-red-400" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children}
      {hint ? (
        <p id={hintId} className="text-xs text-slate-500 dark:text-slate-400">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="text-xs font-medium text-[#DC2626] dark:text-red-400"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

const BASE_CONTROL_CLASSES =
  "w-full min-h-11 rounded-xl border bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 " +
  "disabled:cursor-not-allowed disabled:opacity-60 " +
  "dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus-visible:outline-blue-400";

const VALID_BORDER_CLASSES =
  "border-[#E2E8F0] hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600";

const ERROR_BORDER_CLASSES =
  "border-[#DC2626] focus-visible:outline-[#DC2626] dark:border-red-500";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
  leadingIcon?: React.ReactNode;
}

export function Input({
  hasError = false,
  leadingIcon,
  className = "",
  ...props
}: InputProps) {
  const control = (
    <input
      aria-invalid={hasError ? "true" : undefined}
      className={[
        BASE_CONTROL_CLASSES,
        hasError ? ERROR_BORDER_CLASSES : VALID_BORDER_CLASSES,
        leadingIcon ? "pl-10" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  );

  if (!leadingIcon) {
    return control;
  }

  return (
    <div className="relative flex items-center">
      <span
        className="pointer-events-none absolute left-3.5 inline-flex items-center text-slate-400 dark:text-slate-500"
        aria-hidden="true"
      >
        {leadingIcon}
      </span>
      {control}
    </div>
  );
}

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export function Select({
  hasError = false,
  className = "",
  children,
  ...props
}: SelectProps) {
  return (
    <select
      aria-invalid={hasError ? "true" : undefined}
      className={[
        BASE_CONTROL_CLASSES,
        hasError ? ERROR_BORDER_CLASSES : VALID_BORDER_CLASSES,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </select>
  );
}

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export function Textarea({
  hasError = false,
  className = "",
  rows = 3,
  ...props
}: TextareaProps) {
  return (
    <textarea
      rows={rows}
      aria-invalid={hasError ? "true" : undefined}
      className={[
        BASE_CONTROL_CLASSES,
        "min-h-24 py-2.5",
        hasError ? ERROR_BORDER_CLASSES : VALID_BORDER_CLASSES,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  );
}
