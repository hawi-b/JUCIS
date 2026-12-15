"use client";

import * as React from "react";
import Link from "next/link";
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
  Tag,
} from "@/components/ui";

export interface ReceptionVisitCounts {
  waiting: number;
  withDoctor: number;
  completed: number;
  total: number;
}

export interface ReceptionQueueItem {
  id: string;
  studentId: string;
  doctorId: string | null;
  reason: string;
  status: "WAITING" | "WITH_DOCTOR" | "COMPLETED";
  createdAt: string;
  completedAt: string | null;
  student: {
    id: string;
    studentId: string;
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

export interface ReceptionDashboardClientProps {
  initialCounts: ReceptionVisitCounts;
  initialItems: ReceptionQueueItem[];
}

const POLL_INTERVAL_MS = 15_000;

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

export function ReceptionDashboardClient({
  initialCounts,
  initialItems,
}: ReceptionDashboardClientProps) {
  const [counts, setCounts] = React.useState<ReceptionVisitCounts>(initialCounts);
  const [items, setItems] = React.useState<ReceptionQueueItem[]>(initialItems);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [removingId, setRemovingId] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const refreshQueue = React.useCallback(async () => {
    setIsRefreshing(true);
    try {
      const response = await fetch("/api/visits", {
        method: "GET",
        cache: "no-store",
      });

      if (!response.ok) {
        return;
      }

      const payload = (await response.json()) as {
        counts?: ReceptionVisitCounts;
        items?: ReceptionQueueItem[];
      };

      if (payload.counts) {
        setCounts(payload.counts);
      }
      if (Array.isArray(payload.items)) {
        setItems(payload.items);
      }
    } catch {
      // Keep existing snapshot on transient network failure during background refresh.
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    const handleQueueEvent = () => {
      void refreshQueue();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void refreshQueue();
      }
    };

    window.addEventListener("jucis:visit-created", handleQueueEvent);
    window.addEventListener("jucis:queue-updated", handleQueueEvent);
    window.addEventListener("focus", handleQueueEvent);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshQueue();
      }
    }, POLL_INTERVAL_MS);

    return () => {
      window.removeEventListener("jucis:visit-created", handleQueueEvent);
      window.removeEventListener("jucis:queue-updated", handleQueueEvent);
      window.removeEventListener("focus", handleQueueEvent);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [refreshQueue]);

  async function handleRemoveVisit(visitId: string) {
    setActionError(null);
    setRemovingId(visitId);

    try {
      const response = await fetch(`/api/visits/${visitId}`, {
        method: "DELETE",
        cache: "no-store",
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;

        setActionError(
          payload?.error ??
            "Unable to remove this visit from the queue. Please refresh.",
        );
        if (response.status === 404 || response.status === 409) {
          await refreshQueue();
        }
        return;
      }

      await refreshQueue();
    } catch {
      setActionError(
        "Network error while removing the visit. Please check your connection.",
      );
    } finally {
      setRemovingId(null);
    }
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredItems = React.useMemo(() => {
    if (!normalizedQuery) {
      return items;
    }

    return items.filter((item) => {
      const fullName =
        `${item.student.firstName} ${item.student.lastName}`.toLowerCase();
      return (
        fullName.includes(normalizedQuery) ||
        item.student.studentId.toLowerCase().includes(normalizedQuery) ||
        item.student.patientNumber.toLowerCase().includes(normalizedQuery) ||
        item.reason.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [items, normalizedQuery]);

  return (
    <div className="min-w-0 space-y-6">
      <section
        aria-label="Today's clinic metrics"
        className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
      >
        <Card accentColor="blue">
          <CardHeader className="pb-2">
            <CardDescription>Visits today</CardDescription>
            <CardTitle className="text-2xl font-bold tabular-nums sm:text-3xl">
              {counts.total}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-xs text-slate-500 dark:text-slate-400">
            Total checked-in students
          </CardContent>
        </Card>

        <Card accentColor="amber">
          <CardHeader className="pb-2">
            <CardDescription>Waiting</CardDescription>
            <CardTitle className="text-2xl font-bold tabular-nums sm:text-3xl">
              {counts.waiting}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-xs text-slate-500 dark:text-slate-400">
            In reception queue
          </CardContent>
        </Card>

        <Card accentColor="purple">
          <CardHeader className="pb-2">
            <CardDescription>With doctor</CardDescription>
            <CardTitle className="text-2xl font-bold tabular-nums sm:text-3xl">
              {counts.withDoctor}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-xs text-slate-500 dark:text-slate-400">
            Active consultations
          </CardContent>
        </Card>

        <Card accentColor="emerald">
          <CardHeader className="pb-2">
            <CardDescription>Completed</CardDescription>
            <CardTitle className="text-2xl font-bold tabular-nums sm:text-3xl">
              {counts.completed}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-xs text-slate-500 dark:text-slate-400">
            Finished today
          </CardContent>
        </Card>
      </section>

      <section
        aria-label="Reception workspace"
        className="grid grid-cols-1 gap-6 lg:grid-cols-2"
      >
        <Card className="min-w-0 self-start">
          <CardHeader>
            <CardTitle>Find a student</CardTitle>
            <CardDescription>
              Filter today&apos;s waiting queue or register a new student for
              check-in.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field
              label="University ID or Patient Number"
              htmlFor="reception-queue-search"
              hint="Filters the active queue by student name, University ID, patient number, or reason."
            >
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="reception-queue-search"
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="RU1234/14 or JU-000001"
                  className="min-w-0 flex-1"
                />
                {searchQuery ? (
                  <Button
                    variant="outline"
                    onClick={() => setSearchQuery("")}
                    className="shrink-0"
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
            </Field>

            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <Link
                href="/reception/students/new"
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-r from-[#163E9C] to-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:from-[#133485] hover:to-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400"
              >
                Register New Student
              </Link>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <CardTitle>Waiting queue</CardTitle>
                <Tag variant="info">{items.length} active</Tag>
              </div>
              <Button
                variant="outline"
                size="sm"
                loading={isRefreshing}
                onClick={() => void refreshQueue()}
              >
                Refresh
              </Button>
            </div>
            <CardDescription>
              Ordered FIFO by arrival time. Only waiting visits can be removed.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            {actionError ? (
              <div
                role="alert"
                className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#991B1B] dark:border-red-800/60 dark:bg-red-950/50 dark:text-red-300"
              >
                {actionError}
              </div>
            ) : null}

            {items.length === 0 ? (
              <EmptyState
                title="No patients waiting"
                description="Checked-in students waiting to see a doctor will appear here."
              />
            ) : filteredItems.length === 0 ? (
              <EmptyState
                title="No matching patients"
                description="No active visits match your current search filter."
                action={
                  <Button
                    variant="outline"
                    onClick={() => setSearchQuery("")}
                  >
                    Clear search
                  </Button>
                }
              />
            ) : (
              <ul className="space-y-3">
                {filteredItems.map((item) => {
                  const fullName = `${item.student.firstName} ${item.student.lastName}`;
                  const isWaiting = item.status === "WAITING";
                  const isRemoving = removingId === item.id;

                  return (
                    <li
                      key={item.id}
                      className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-slate-50/60 p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/60"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div
                          aria-hidden="true"
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#E6F0FF] to-[#DDD6FE] text-xs font-bold text-[#163E9C] dark:from-blue-950 dark:to-violet-950 dark:text-blue-200"
                        >
                          {getInitials(
                            item.student.firstName,
                            item.student.lastName,
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-slate-900 break-words dark:text-white">
                              {fullName}
                            </p>
                            <Tag
                              variant={
                                item.status === "WITH_DOCTOR"
                                  ? "WITH_DOCTOR"
                                  : "WAITING"
                              }
                            />
                          </div>

                          <p className="text-xs font-medium text-slate-600 break-words dark:text-slate-300">
                            {item.student.patientNumber} ·{" "}
                            {item.student.studentId} · Checked in{" "}
                            {formatArrivalTime(item.createdAt)}
                          </p>

                          <p className="text-sm text-slate-700 break-words dark:text-slate-200">
                            {item.reason}
                          </p>

                          {item.status === "WITH_DOCTOR" && item.doctor ? (
                            <p className="text-xs text-violet-700 break-words dark:text-violet-300">
                              With {item.doctor.name}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {isWaiting ? (
                        <div className="flex shrink-0 items-center sm:justify-end">
                          <Button
                            variant="outline"
                            size="sm"
                            loading={isRemoving}
                            disabled={removingId !== null}
                            onClick={() => void handleRemoveVisit(item.id)}
                          >
                            Remove
                          </Button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
