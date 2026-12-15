"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Field,
  Input,
} from "@/components/ui";

export interface StudentSearchCardProps {
  query?: string;
  onQueryChange?: (value: string) => void;
  canRegisterNewStudent?: boolean;
  title?: string;
  description?: string;
  hint?: string;
}

interface SearchApiResponse {
  found?: boolean;
  student?: { id: string } | null;
  error?: string;
  fieldErrors?: { query?: string };
}

export function StudentSearchCard({
  query: controlledQuery,
  onQueryChange,
  canRegisterNewStudent = false,
  title = "Find a student",
  description = "Look up any registered student by University ID or Patient Number.",
  hint = "Enter an exact University ID (e.g. RU1234/14) or Patient Number (e.g. JU-000001).",
}: StudentSearchCardProps) {
  const router = useRouter();
  const [internalQuery, setInternalQuery] = React.useState("");
  const [isSearching, setIsSearching] = React.useState(false);
  const [notFound, setNotFound] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const queryValue =
    controlledQuery !== undefined ? controlledQuery : internalQuery;

  function updateQuery(nextValue: string) {
    if (controlledQuery === undefined) {
      setInternalQuery(nextValue);
    }
    onQueryChange?.(nextValue);
    if (notFound) {
      setNotFound(false);
    }
    if (errorMessage) {
      setErrorMessage(null);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setNotFound(false);

    const trimmed = queryValue.trim();
    if (trimmed.length < 2) {
      setErrorMessage("Enter at least 2 characters to search.");
      return;
    }

    setIsSearching(true);
    try {
      const response = await fetch("/api/students/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({ query: trimmed }),
      });

      const payload = (await response.json().catch(() => null)) as
        | SearchApiResponse
        | null;

      if (!response.ok) {
        setErrorMessage(
          payload?.fieldErrors?.query ??
            payload?.error ??
            "Unable to search students right now. Please try again.",
        );
        return;
      }

      if (payload?.found && payload.student?.id) {
        router.push(`/students/${payload.student.id}`);
        return;
      }

      setNotFound(true);
    } catch {
      setErrorMessage(
        "Network error while searching for the student. Please try again.",
      );
    } finally {
      setIsSearching(false);
    }
  }

  return (
    <Card className="min-w-0 self-start">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
          <Field
            label="University ID or Patient Number"
            htmlFor="student-identifier-search"
            hint={hint}
            error={errorMessage ?? undefined}
          >
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="student-identifier-search"
                name="query"
                type="search"
                value={queryValue}
                onChange={(event) => updateQuery(event.target.value)}
                placeholder="RU1234/14 or JU-000001"
                disabled={isSearching}
                className="min-w-0 flex-1"
              />
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  loading={isSearching}
                  className="min-h-11 flex-1 sm:flex-initial"
                >
                  Search
                </Button>
                {queryValue ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSearching}
                    onClick={() => updateQuery("")}
                    className="min-h-11 shrink-0"
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
            </div>
          </Field>
        </form>

        {notFound ? (
          <EmptyState
            title="Student not found"
            description="No registered student matched that University ID or Patient Number."
            action={
              canRegisterNewStudent ? (
                <Link
                  href="/reception/students/new"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-r from-[#163E9C] to-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:from-[#133485] hover:to-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400"
                >
                  Register New Student
                </Link>
              ) : undefined
            }
          />
        ) : null}

        {canRegisterNewStudent ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Link
              href="/reception/students/new"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-r from-[#163E9C] to-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:from-[#133485] hover:to-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400"
            >
              Register New Student
            </Link>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
