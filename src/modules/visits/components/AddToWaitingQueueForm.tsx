"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Field,
  Tag,
  Textarea,
} from "@/components/ui";

export interface AddToWaitingQueueFormProps {
  studentId: string;
  patientNumber: string;
  studentName?: string;
}

interface CreateVisitErrorResponse {
  error?: string;
  fieldErrors?: {
    studentId?: string;
    reason?: string;
  };
  existingVisitId?: string;
}

const MIN_REASON_LENGTH = 2;
const MAX_REASON_LENGTH = 500;

export function AddToWaitingQueueForm({
  studentId,
  patientNumber,
  studentName,
}: AddToWaitingQueueFormProps) {
  const router = useRouter();
  const [reason, setReason] = React.useState("");
  const [reasonError, setReasonError] = React.useState<string | undefined>();
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [isDuplicateOpenVisit, setIsDuplicateOpenVisit] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const trimmedReason = reason.trim();
    if (trimmedReason.length < MIN_REASON_LENGTH) {
      setReasonError("Reason for visit must be at least 2 characters.");
      setSubmitError(null);
      setIsDuplicateOpenVisit(false);
      return;
    }

    if (trimmedReason.length > MAX_REASON_LENGTH) {
      setReasonError("Reason must be 500 characters or fewer.");
      setSubmitError(null);
      setIsDuplicateOpenVisit(false);
      return;
    }

    setReasonError(undefined);
    setSubmitError(null);
    setIsDuplicateOpenVisit(false);
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/visits", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({
          studentId,
          reason: trimmedReason,
        }),
      });

      if (!response.ok) {
        const data = (await response
          .json()
          .catch(() => ({}))) as CreateVisitErrorResponse;

        if (response.status === 400) {
          setReasonError(data.fieldErrors?.reason);
          setSubmitError(
            data.error ?? "Please enter a valid reason for the visit.",
          );
          return;
        }

        if (response.status === 409) {
          setIsDuplicateOpenVisit(true);
          setSubmitError(
            data.error ??
              "This student already has an open visit in today's queue.",
          );
          return;
        }

        setSubmitError(
          data.error ?? "Unable to add student to the waiting queue.",
        );
        return;
      }

      window.dispatchEvent(new CustomEvent("jucis:visit-created"));
      router.push("/reception");
      router.refresh();
    } catch {
      setSubmitError(
        "Network error while adding student to the waiting queue. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card accentColor="blue" className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <CardTitle>Add to Waiting Queue</CardTitle>
            <CardDescription className="break-words">
              {studentName
                ? `Queue ${studentName} for today's clinic consultation.`
                : "Queue this student for today's clinic consultation."}
            </CardDescription>
          </div>
          <Tag variant="info">{patientNumber}</Tag>
        </div>
      </CardHeader>

      <form onSubmit={handleSubmit} noValidate>
        <CardContent className="space-y-4">
          {isDuplicateOpenVisit && submitError ? (
            <div
              role="alert"
              className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm dark:border-amber-800/60 dark:bg-amber-950/40"
            >
              <p className="font-semibold text-[#92400E] dark:text-amber-200">
                {submitError}
              </p>
              <p className="mt-1 text-[#78350F] dark:text-amber-300">
                Check today&apos;s waiting queue on the reception dashboard before
                creating another visit.
              </p>
              <div className="mt-3">
                <Link
                  href="/reception"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#F59E0B]/40 bg-white px-4 text-sm font-semibold text-[#92400E] transition-colors hover:bg-amber-50 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
                >
                  View Reception Queue
                </Link>
              </div>
            </div>
          ) : null}

          {!isDuplicateOpenVisit && submitError ? (
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm font-medium text-[#991B1B] dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-200"
            >
              {submitError}
            </div>
          ) : null}

          <Field
            label="Reason for Visit"
            htmlFor="visit-reason"
            required
            hint="Briefly describe the student's chief complaint (2–500 characters)."
            error={reasonError}
          >
            <Textarea
              id="visit-reason"
              name="reason"
              required
              rows={3}
              maxLength={MAX_REASON_LENGTH}
              placeholder="e.g. Fever and sore throat"
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                if (reasonError) {
                  setReasonError(undefined);
                }
              }}
              hasError={Boolean(reasonError)}
            />
          </Field>
        </CardContent>

        <CardFooter className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
          <Button
            type="submit"
            variant="primary"
            loading={isSubmitting}
            className="w-full sm:w-auto"
          >
            {isSubmitting ? "Adding to Queue..." : "Add to waiting queue"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
