import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Tag,
} from "@/components/ui";
import type { SafeStudent } from "../student.types";

export interface StudentProfileViewProps {
  student: SafeStudent;
  backHref: string;
  backLabel: string;
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function StudentProfileView({
  student,
  backHref,
  backLabel,
}: StudentProfileViewProps) {
  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
        >
          <span aria-hidden="true">&larr;</span>
          <span>{backLabel}</span>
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
                Student Profile &amp; Demographics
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
    </div>
  );
}
