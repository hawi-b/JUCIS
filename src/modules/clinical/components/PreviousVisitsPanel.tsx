"use client";

import * as React from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Tag,
} from "@/components/ui";
import type {
  ClinicalMedicalRecord,
  ClinicalPrescriptionItem,
  ClinicalVisitDoctor,
} from "../clinical.types";

export interface SerializedPreviousVisitItem {
  id: string;
  reason: string;
  status: "WAITING" | "WITH_DOCTOR" | "COMPLETED";
  createdAt: string;
  completedAt: string | null;
  doctor: ClinicalVisitDoctor | null;
  medicalRecord: ClinicalMedicalRecord | null;
  prescriptions: ClinicalPrescriptionItem[];
}

export interface PreviousVisitsPanelProps {
  previousVisits: SerializedPreviousVisitItem[];
  className?: string;
}

function formatDateTime(isoDate: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(isoDate));
}

export function PreviousVisitsPanel({
  previousVisits,
  className = "",
}: PreviousVisitsPanelProps) {
  const [isExpanded, setIsExpanded] = React.useState(false);

  const latestVisit = previousVisits[0] ?? null;
  const latestSummary = latestVisit
    ? latestVisit.medicalRecord?.diagnosis ?? latestVisit.reason
    : "No prior visits recorded";

  return (
    <section
      aria-label="Previous clinical visits"
      className={["min-w-0 space-y-3", className].filter(Boolean).join(" ")}
    >
      <div className="flex items-center justify-between gap-2 lg:hidden">
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls="previous-visits-panel-content"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3 text-left shadow-xs transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Previous Visits
              </span>
              <Tag variant="neutral">{previousVisits.length}</Tag>
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {latestSummary}
            </p>
          </div>
          <span className="shrink-0 text-xs font-semibold text-[#163E9C] dark:text-blue-300">
            {isExpanded ? "Hide" : "Show"}
          </span>
        </button>
      </div>

      <div className="hidden items-center justify-between gap-2 lg:flex">
        <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
          Previous Visits
        </h2>
        <Tag variant="neutral">
          {previousVisits.length}{" "}
          {previousVisits.length === 1 ? "visit" : "visits"}
        </Tag>
      </div>

      <div
        id="previous-visits-panel-content"
        className={isExpanded ? "block space-y-3" : "hidden space-y-3 lg:block"}
      >
        {previousVisits.length === 0 ? (
          <EmptyState
            title="No prior visits"
            description="This student has no previous recorded clinic visits."
          />
        ) : (
          previousVisits.map((visit) => (
            <Card key={visit.id} className="min-w-0">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <CardTitle className="text-sm">
                      {formatDateTime(visit.createdAt)}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Attending:{" "}
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {visit.doctor?.name ?? "Unassigned"}
                      </span>
                    </CardDescription>
                  </div>
                  <Tag variant={visit.status} />
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Chief Complaint
                  </p>
                  <p className="mt-1 text-sm text-slate-900 break-words dark:text-slate-100">
                    {visit.reason}
                  </p>
                </div>

                {visit.medicalRecord ? (
                  <div className="space-y-2 rounded-xl border border-[#BFDBFE]/70 bg-[#F0F6FF]/50 p-3 dark:border-blue-900/50 dark:bg-blue-950/20">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#1E40AF] dark:text-blue-300">
                        Diagnosis
                      </p>
                      <p className="mt-1 text-sm font-medium text-slate-900 break-words dark:text-slate-100">
                        {visit.medicalRecord.diagnosis}
                      </p>
                    </div>

                    {visit.medicalRecord.notes ? (
                      <div className="border-t border-[#BFDBFE]/50 pt-2 dark:border-blue-900/40">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Clinical Notes
                        </p>
                        <p className="mt-1 text-xs text-slate-700 whitespace-pre-wrap break-words dark:text-slate-300">
                          {visit.medicalRecord.notes}
                        </p>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-xs italic text-slate-500 dark:text-slate-400">
                    No clinical record documented for this visit.
                  </p>
                )}

                {visit.prescriptions.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Prescriptions ({visit.prescriptions.length})
                    </p>
                    <div className="space-y-2">
                      {visit.prescriptions.map((rx) => (
                        <div
                          key={rx.id}
                          className="min-w-0 rounded-xl border border-[#A7F3D0]/80 bg-[#ECFDF5]/60 p-2.5 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/20"
                        >
                          <p className="font-semibold text-slate-900 break-words dark:text-white">
                            {rx.medication}
                          </p>
                          <p className="mt-0.5 font-medium text-[#065F46] break-words dark:text-emerald-300">
                            {rx.dosage} &bull; {rx.frequency} &bull;{" "}
                            {rx.duration}
                          </p>
                          {rx.instructions ? (
                            <p className="mt-1 text-slate-600 break-words dark:text-slate-300">
                              {rx.instructions}
                            </p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </section>
  );
}
