"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, CardContent, EmptyState, Tag } from "@/components/ui";

export interface DoctorQueueItem {
  id: string;
  studentId: string;
  doctorId: string | null;
  reason: string;
  status: "WAITING" | "WITH_DOCTOR" | "COMPLETED";
  createdAt: string;
  student: {
    id: string;
    patientNumber: string;
    firstName: string;
    lastName: string;
    sex: "MALE" | "FEMALE";
    faculty: string;
    department: string;
    academicYear: number;
  };
  doctor: {
    id: string;
    name: string;
  } | null;
}

type QueueFilter = "ALL" | "WAITING" | "WITH_DOCTOR";

export interface DoctorQueueListProps {
  items: DoctorQueueItem[];
  currentDoctorId: string;
}

function formatArrivalTime(isoDate: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(isoDate));
}

function getInitials(firstName: string, lastName: string): string {
  const first = firstName.trim().charAt(0).toUpperCase();
  const last = lastName.trim().charAt(0).toUpperCase();
  return `${first}${last}` || "PT";
}

export function DoctorQueueList({
  items,
  currentDoctorId,
}: DoctorQueueListProps) {
  const router = useRouter();
  const [filter, setFilter] = React.useState<QueueFilter>("ALL");
  const [startingVisitId, setStartingVisitId] = React.useState<string | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const waitingCount = items.filter((item) => item.status === "WAITING").length;
  const withDoctorCount = items.filter(
    (item) => item.status === "WITH_DOCTOR",
  ).length;

  const filteredItems = React.useMemo(() => {
    if (filter === "ALL") return items;
    return items.filter((item) => item.status === filter);
  }, [filter, items]);

  async function handleStartConsultation(item: DoctorQueueItem) {
    setErrorMessage(null);
    setStartingVisitId(item.id);

    try {
      const response = await fetch(`/api/visits/${item.id}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: "WITH_DOCTOR" }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;

        if (response.status === 409) {
          setErrorMessage(
            payload?.error ??
              "This visit was already claimed or updated. Queue refreshed.",
          );
          router.refresh();
          return;
        }

        setErrorMessage(
          payload?.error ??
            "Unable to start consultation. Please try again.",
        );
        return;
      }

      router.push(`/doctor/patients/${item.student.id}`);
      router.refresh();
    } catch {
      setErrorMessage(
        "Network error while starting consultation. Please check your connection.",
      );
    } finally {
      setStartingVisitId(null);
    }
  }

  const filterTabs: { id: QueueFilter; label: string; count: number }[] = [
    { id: "ALL", label: "All Active", count: items.length },
    { id: "WAITING", label: "Waiting", count: waitingCount },
    { id: "WITH_DOCTOR", label: "With Doctor", count: withDoctorCount },
  ];

  return (
    <div className="min-w-0 space-y-4">
      <div
        role="tablist"
        aria-label="Filter active patients"
        className="flex flex-wrap gap-2"
      >
        {filterTabs.map((tab) => {
          const isSelected = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setFilter(tab.id)}
              className={[
                "inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors cursor-pointer",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400",
                isSelected
                  ? "border-[#2563EB] bg-[#163E9C] text-white shadow-xs dark:border-blue-500 dark:bg-blue-600"
                  : "border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800",
              ].join(" ")}
            >
              <span>{tab.label}</span>
              <span
                className={[
                  "inline-flex min-w-6 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold",
                  isSelected
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
                ].join(" ")}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#991B1B] dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-200"
        >
          {errorMessage}
        </div>
      ) : null}

      {filteredItems.length === 0 ? (
        <EmptyState
          title="No patients in this view"
          description={
            filter === "ALL"
              ? "There are currently no waiting or active consultations in today's queue."
              : "No patients match the selected queue filter right now."
          }
        />
      ) : (
        <ul className="space-y-3" aria-label="Today's active patient queue">
          {filteredItems.map((item) => {
            const isStarting = startingVisitId === item.id;
            const isBusy = startingVisitId !== null;
            const isMine =
              item.status === "WITH_DOCTOR" &&
              item.doctorId === currentDoctorId;
            const isOtherDoctor =
              item.status === "WITH_DOCTOR" &&
              item.doctorId !== currentDoctorId;

            return (
              <li key={item.id} className="min-w-0">
                <Card className="min-w-0">
                  <CardContent className="p-4 sm:p-5">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-start gap-3.5">
                        <div
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#E6F0FF] text-sm font-bold text-[#163E9C] dark:bg-blue-950 dark:text-blue-200"
                          aria-hidden="true"
                        >
                          {getInitials(
                            item.student.firstName,
                            item.student.lastName,
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold text-slate-900 break-words dark:text-white">
                              {item.student.firstName} {item.student.lastName}
                            </h3>
                            <Tag variant="info">
                              {item.student.patientNumber}
                            </Tag>
                            <Tag variant={item.status} />
                          </div>

                          <p className="text-sm text-slate-700 break-words dark:text-slate-300">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              Complaint:
                            </span>{" "}
                            {item.reason}
                          </p>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            <span className="break-words">
                              {item.student.faculty} &bull;{" "}
                              {item.student.department} (Yr{" "}
                              {item.student.academicYear})
                            </span>
                            <span>
                              Arrived {formatArrivalTime(item.createdAt)}
                            </span>
                            {isOtherDoctor && item.doctor ? (
                              <Tag variant="neutral">
                                With Dr. {item.doctor.name}
                              </Tag>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
                        {item.status === "WAITING" ? (
                          <Button
                            variant="primary"
                            loading={isStarting}
                            disabled={isBusy}
                            onClick={() => void handleStartConsultation(item)}
                            className="w-full sm:w-auto"
                          >
                            Start Consultation
                          </Button>
                        ) : isMine ? (
                          <Link
                            href={`/doctor/patients/${item.student.id}`}
                            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#163E9C] to-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:from-[#133485] hover:to-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:w-auto dark:focus-visible:outline-blue-400"
                          >
                            Open Patient
                          </Link>
                        ) : (
                          <Link
                            href={`/doctor/patients/${item.student.id}`}
                            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:w-auto dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
                          >
                            View History
                          </Link>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
