import Link from "next/link";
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
  ClinicalVisitHistoryItem,
  PatientDemographics,
} from "../clinical.types";

export interface PatientHistoryViewProps {
  student: PatientDemographics;
  visits: ClinicalVisitHistoryItem[];
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function PatientHistoryView({
  student,
  visits,
}: PatientHistoryViewProps) {
  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/doctor"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
        >
          <span aria-hidden="true">&larr;</span>
          <span>Doctor Dashboard</span>
        </Link>
      </div>

      <Card accentColor="blue" className="min-w-0">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="text-xl break-words">
                {student.firstName} {student.lastName}
              </CardTitle>
              <CardDescription>
                Student Clinical Profile &amp; Demographics
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Tag variant="info">{student.patientNumber}</Tag>
              <Tag variant="neutral">{student.sex}</Tag>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div className="min-w-0 rounded-xl border border-slate-100 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                University ID
              </dt>
              <dd className="mt-1 font-semibold text-slate-900 break-words dark:text-slate-100">
                {student.studentId}
              </dd>
            </div>

            <div className="min-w-0 rounded-xl border border-slate-100 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Date of Birth
              </dt>
              <dd className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                {formatDate(student.dateOfBirth)}
              </dd>
            </div>

            <div className="min-w-0 rounded-xl border border-slate-100 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Academic Year
              </dt>
              <dd className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                Year {student.academicYear}
              </dd>
            </div>

            <div className="min-w-0 rounded-xl border border-slate-100 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Faculty
              </dt>
              <dd className="mt-1 font-semibold text-slate-900 break-words dark:text-slate-100">
                {student.faculty}
              </dd>
            </div>

            <div className="min-w-0 rounded-xl border border-slate-100 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Department
              </dt>
              <dd className="mt-1 font-semibold text-slate-900 break-words dark:text-slate-100">
                {student.department}
              </dd>
            </div>

            <div className="min-w-0 rounded-xl border border-slate-100 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Contact
              </dt>
              <dd className="mt-1 font-medium text-slate-900 break-words dark:text-slate-100">
                {student.phone || student.email ? (
                  <span className="flex flex-col gap-0.5">
                    {student.phone ? <span>{student.phone}</span> : null}
                    {student.email ? (
                      <span className="text-xs text-slate-600 dark:text-slate-400">
                        {student.email}
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">
                    Not provided
                  </span>
                )}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <section aria-label="Previous visits and clinical history" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Clinical Visit History
          </h2>
          <Tag variant="neutral">
            {visits.length} {visits.length === 1 ? "visit" : "visits"}
          </Tag>
        </div>

        {visits.length === 0 ? (
          <EmptyState
            title="No prior visits"
            description="This student has no recorded clinic visits yet."
          />
        ) : (
          <div className="space-y-4">
            {visits.map((visit) => (
              <Card key={visit.id} className="min-w-0">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <CardTitle className="text-base">
                        {formatDateTime(visit.createdAt)}
                      </CardTitle>
                      <CardDescription>
                        Attending Doctor:{" "}
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {visit.doctor?.name ?? "Unassigned"}
                        </span>
                      </CardDescription>
                    </div>
                    <Tag variant={visit.status} />
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Chief Complaint
                    </p>
                    <p className="mt-1 text-sm text-slate-900 break-words dark:text-slate-100">
                      {visit.reason}
                    </p>
                  </div>

                  {visit.medicalRecord ? (
                    <div className="space-y-2 rounded-xl border border-[#BFDBFE]/70 bg-[#F0F6FF]/50 p-3.5 dark:border-blue-900/50 dark:bg-blue-950/20">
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
                          <p className="mt-1 text-sm text-slate-700 whitespace-pre-wrap break-words dark:text-slate-300">
                            {visit.medicalRecord.notes}
                          </p>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-sm italic text-slate-500 dark:text-slate-400">
                      No clinical record documented for this visit yet.
                    </p>
                  )}

                  {visit.prescriptions.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Prescriptions ({visit.prescriptions.length})
                      </p>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {visit.prescriptions.map((rx) => (
                          <div
                            key={rx.id}
                            className="min-w-0 rounded-xl border border-[#A7F3D0]/80 bg-[#ECFDF5]/60 p-3 text-sm dark:border-emerald-900/60 dark:bg-emerald-950/20"
                          >
                            <p className="font-semibold text-slate-900 break-words dark:text-white">
                              {rx.medication}
                            </p>
                            <p className="mt-0.5 text-xs font-medium text-[#065F46] break-words dark:text-emerald-300">
                              {rx.dosage} &bull; {rx.frequency} &bull;{" "}
                              {rx.duration}
                            </p>
                            {rx.instructions ? (
                              <p className="mt-1.5 text-xs text-slate-600 break-words dark:text-slate-300">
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
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
