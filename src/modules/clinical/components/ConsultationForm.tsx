"use client";

import * as React from "react";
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
  Input,
  Tag,
  Textarea,
} from "@/components/ui";
import {
  consultationInputSchema,
  type ConsultationInput,
} from "../clinical.schema";
import type { ConsultationSubmitResult } from "../clinical.types";
import { useUnsavedChangesGuard } from "./useUnsavedChangesGuard";

interface PrescriptionDraft {
  key: string;
  medication: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export interface ConsultationFormProps {
  visitId: string;
  onSubmitConsultation?: (
    payload: ConsultationInput,
  ) => Promise<ConsultationSubmitResult>;
  className?: string;
}

function createEmptyPrescriptionDraft(key: string): PrescriptionDraft {
  return {
    key,
    medication: "",
    dosage: "",
    frequency: "",
    duration: "",
    instructions: "",
  };
}

export function ConsultationForm({
  visitId,
  onSubmitConsultation,
  className = "",
}: ConsultationFormProps) {
  const router = useRouter();
  const nextRowKeyRef = React.useRef(1);

  const [diagnosis, setDiagnosis] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [prescriptions, setPrescriptions] = React.useState<PrescriptionDraft[]>(
    [],
  );
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isSubmitted, setIsSubmitted] = React.useState(false);

  const isDirty =
    !isSubmitted &&
    (diagnosis.trim().length > 0 ||
      notes.trim().length > 0 ||
      prescriptions.length > 0);

  const { allowNextNavigation } = useUnsavedChangesGuard(
    isDirty && !isSubmitting,
  );

  function clearFieldError(fieldKey: string) {
    setFieldErrors((prev) => {
      if (!(fieldKey in prev)) return prev;
      const next = { ...prev };
      delete next[fieldKey];
      return next;
    });
  }

  function handleAddPrescription() {
    const key = `rx_${nextRowKeyRef.current++}`;
    setPrescriptions((prev) => [...prev, createEmptyPrescriptionDraft(key)]);
    setSubmitError(null);
  }

  function handleRemovePrescription(indexToRemove: number) {
    setPrescriptions((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setFieldErrors((prev) => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith("prescriptions.")) {
          next[k] = v;
        }
      }
      return next;
    });
    setSubmitError(null);
  }

  function handlePrescriptionChange(
    index: number,
    field: keyof Omit<PrescriptionDraft, "key">,
    value: string,
  ) {
    setPrescriptions((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row)),
    );
    clearFieldError(`prescriptions.${index}.${field}`);
  }

  async function submitViaApi(
    payload: ConsultationInput,
  ): Promise<ConsultationSubmitResult> {
    try {
      const response = await fetch(`/api/visits/${visitId}/complete`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const body = (await response.json().catch(() => null)) as {
        error?: string;
        fieldErrors?: Record<string, string>;
      } | null;

      if (!response.ok) {
        return {
          ok: false,
          error:
            body?.error ??
            "Unable to complete consultation. Please review your entries and try again.",
          fieldErrors: body?.fieldErrors,
        };
      }

      return { ok: true };
    } catch {
      return {
        ok: false,
        error:
          "Network error while saving consultation. Your entries are preserved; please try again.",
      };
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setSubmitError(null);
    setFieldErrors({});

    const rawPayload = {
      diagnosis,
      notes,
      prescriptions: prescriptions.map((row) => ({
        medication: row.medication,
        dosage: row.dosage,
        frequency: row.frequency,
        duration: row.duration,
        instructions: row.instructions,
      })),
    };

    const parsed = consultationInputSchema.safeParse(rawPayload);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join(".");
        if (key && !(key in nextErrors)) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setSubmitError(
        "Please fix the highlighted fields before completing the consultation.",
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const result = onSubmitConsultation
        ? await onSubmitConsultation(parsed.data)
        : await submitViaApi(parsed.data);

      if (!result.ok) {
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        setSubmitError(result.error);
        return;
      }

      setIsSubmitted(true);
      allowNextNavigation();
      router.push("/doctor");
      router.refresh();
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      noValidate
      className={["min-w-0", className].filter(Boolean).join(" ")}
    >
      <Card accentColor="purple" className="min-w-0">
        <CardHeader>
          <CardTitle className="text-lg">Consultation &amp; Diagnosis</CardTitle>
          <CardDescription>
            Record diagnosis, clinical notes, and any prescriptions to complete
            this visit.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {submitError ? (
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#991B1B] dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-200"
            >
              {submitError}
            </div>
          ) : null}

          <Field
            label="Diagnosis"
            htmlFor="consultation-diagnosis"
            required
            error={fieldErrors.diagnosis}
          >
            <Textarea
              id="consultation-diagnosis"
              name="diagnosis"
              value={diagnosis}
              onChange={(e) => {
                setDiagnosis(e.target.value);
                clearFieldError("diagnosis");
              }}
              placeholder="Enter primary clinical diagnosis..."
              hasError={Boolean(fieldErrors.diagnosis)}
              disabled={isSubmitting}
              className="min-h-24"
            />
          </Field>

          <Field
            label="Clinical Notes"
            htmlFor="consultation-notes"
            hint="Optional physical exam findings, vitals, or follow-up instructions"
            error={fieldErrors.notes}
          >
            <Textarea
              id="consultation-notes"
              name="notes"
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                clearFieldError("notes");
              }}
              placeholder="Optional clinical notes..."
              hasError={Boolean(fieldErrors.notes)}
              disabled={isSubmitting}
              className="min-h-24"
            />
          </Field>

          <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Prescriptions
                </h3>
                <Tag variant="neutral">{prescriptions.length}</Tag>
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={handleAddPrescription}
                disabled={isSubmitting || prescriptions.length >= 20}
              >
                + Add Prescription
              </Button>
            </div>

            {fieldErrors.prescriptions ? (
              <p
                role="alert"
                className="text-xs font-medium text-[#DC2626] dark:text-red-400"
              >
                {fieldErrors.prescriptions}
              </p>
            ) : null}

            {prescriptions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
                No prescriptions added. Click &ldquo;+ Add Prescription&rdquo;
                if medication is required.
              </p>
            ) : (
              <div className="space-y-3">
                {prescriptions.map((rx, index) => (
                  <div
                    key={rx.key}
                    className="min-w-0 space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-3.5 dark:border-slate-700 dark:bg-slate-900/70"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                        Prescription #{index + 1}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Remove prescription ${index + 1}`}
                        onClick={() => handleRemovePrescription(index)}
                        disabled={isSubmitting}
                      >
                        Remove
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field
                        label="Medication"
                        htmlFor={`rx-${rx.key}-medication`}
                        required
                        error={fieldErrors[`prescriptions.${index}.medication`]}
                      >
                        <Input
                          id={`rx-${rx.key}-medication`}
                          value={rx.medication}
                          onChange={(e) =>
                            handlePrescriptionChange(
                              index,
                              "medication",
                              e.target.value,
                            )
                          }
                          placeholder="e.g. Amoxicillin"
                          hasError={Boolean(
                            fieldErrors[`prescriptions.${index}.medication`],
                          )}
                          disabled={isSubmitting}
                        />
                      </Field>

                      <Field
                        label="Dosage"
                        htmlFor={`rx-${rx.key}-dosage`}
                        required
                        error={fieldErrors[`prescriptions.${index}.dosage`]}
                      >
                        <Input
                          id={`rx-${rx.key}-dosage`}
                          value={rx.dosage}
                          onChange={(e) =>
                            handlePrescriptionChange(
                              index,
                              "dosage",
                              e.target.value,
                            )
                          }
                          placeholder="e.g. 500mg"
                          hasError={Boolean(
                            fieldErrors[`prescriptions.${index}.dosage`],
                          )}
                          disabled={isSubmitting}
                        />
                      </Field>

                      <Field
                        label="Frequency"
                        htmlFor={`rx-${rx.key}-frequency`}
                        required
                        error={fieldErrors[`prescriptions.${index}.frequency`]}
                      >
                        <Input
                          id={`rx-${rx.key}-frequency`}
                          value={rx.frequency}
                          onChange={(e) =>
                            handlePrescriptionChange(
                              index,
                              "frequency",
                              e.target.value,
                            )
                          }
                          placeholder="e.g. Every 8 hours"
                          hasError={Boolean(
                            fieldErrors[`prescriptions.${index}.frequency`],
                          )}
                          disabled={isSubmitting}
                        />
                      </Field>

                      <Field
                        label="Duration"
                        htmlFor={`rx-${rx.key}-duration`}
                        required
                        error={fieldErrors[`prescriptions.${index}.duration`]}
                      >
                        <Input
                          id={`rx-${rx.key}-duration`}
                          value={rx.duration}
                          onChange={(e) =>
                            handlePrescriptionChange(
                              index,
                              "duration",
                              e.target.value,
                            )
                          }
                          placeholder="e.g. 7 days"
                          hasError={Boolean(
                            fieldErrors[`prescriptions.${index}.duration`],
                          )}
                          disabled={isSubmitting}
                        />
                      </Field>

                      <Field
                        label="Instructions"
                        htmlFor={`rx-${rx.key}-instructions`}
                        className="sm:col-span-2"
                        error={
                          fieldErrors[`prescriptions.${index}.instructions`]
                        }
                      >
                        <Input
                          id={`rx-${rx.key}-instructions`}
                          value={rx.instructions}
                          onChange={(e) =>
                            handlePrescriptionChange(
                              index,
                              "instructions",
                              e.target.value,
                            )
                          }
                          placeholder="Optional (e.g. Take after meals)"
                          hasError={Boolean(
                            fieldErrors[`prescriptions.${index}.instructions`],
                          )}
                          disabled={isSubmitting}
                        />
                      </Field>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>

        <CardFooter className="justify-between">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {isDirty ? "Unsaved changes" : "No unsaved changes"}
          </p>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={isSubmitting}
            className="w-full sm:w-auto"
          >
            Complete Consultation
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}
