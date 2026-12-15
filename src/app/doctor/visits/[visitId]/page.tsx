import { Suspense } from "react";
import Link from "next/link";
import { AppShell } from "@/components/shell/AppShell";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Tag,
} from "@/components/ui";
import { getShellAuthState } from "@/lib/auth";
import { getConsultationContext } from "@/modules/clinical/clinical.service";
import { ConsultationForm } from "@/modules/clinical/components/ConsultationForm";
import {
  PreviousVisitsPanel,
  type SerializedPreviousVisitItem,
} from "@/modules/clinical/components/PreviousVisitsPanel";
import { getNavItemsForRole } from "@/modules/navigation/nav";

function ConsultationPageSkeleton() {
  return (
    <AppShell navItems={[]} authStatus="unauthenticated">
      <div className="space-y-6 animate-pulse">
        <div className="h-11 w-48 rounded-xl bg-white/70 dark:bg-slate-800/60" />
        <div className="h-44 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-96 rounded-2xl bg-white/70 lg:col-span-7 dark:bg-slate-800/60" />
          <div className="h-72 rounded-2xl bg-white/70 lg:col-span-5 dark:bg-slate-800/60" />
        </div>
      </div>
    </AppShell>
  );
}

function formatArrivalTime(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function getErrorTitle(
  code:
    | "VALIDATION_ERROR"
    | "NOT_FOUND"
    | "FORBIDDEN"
    | "CONFLICT"
    | "ALREADY_COMPLETED",
): string {
  switch (code) {
    case "NOT_FOUND":
      return "Visit not found";
    case "FORBIDDEN":
      return "Assigned to another doctor";
    case "CONFLICT":
      return "Visit updated concurrently";
    case "ALREADY_COMPLETED":
      return "Visit already completed";
    case "VALIDATION_ERROR":
      return "Invalid visit identifier";
  }
}

async function ConsultationPageContent({
  params,
}: {
  params: Promise<{ visitId: string }>;
}) {
  const authState = await getShellAuthState();

  if (authState.status === "unauthenticated") {
    return (
      <AppShell navItems={[]} authStatus="unauthenticated">
        <EmptyState
          title="Sign in required"
          description="Use your Jimma University Clinic doctor account to conduct patient consultations."
          action={
            <Link
              href="/sign-in"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-r from-[#163E9C] to-[#2563EB] px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:from-[#133485] hover:to-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400"
            >
              Sign in with Staff Account
            </Link>
          }
        />
      </AppShell>
    );
  }

  if (authState.status === "forbidden") {
    return (
      <AppShell navItems={[]} authStatus="forbidden">
        <ErrorState
          title="Staff account not provisioned or inactive"
          description={authState.message}
        />
      </AppShell>
    );
  }

  const { user } = authState;
  const navItems = getNavItemsForRole(user.role);

  if (user.role !== "DOCTOR") {
    return (
      <AppShell navItems={navItems} user={user} authStatus="authenticated">
        <ErrorState
          title="Access denied"
          description="Only Doctor staff are authorized to access consultation workspaces."
          action={
            <Link
              href="/"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Return to Home
            </Link>
          }
        />
      </AppShell>
    );
  }

  const { visitId } = await params;
  const result = await getConsultationContext(visitId);

  if (!result.ok) {
    return (
      <AppShell navItems={navItems} user={user} authStatus="authenticated">
        <ErrorState
          title={getErrorTitle(result.code)}
          description={result.error}
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/doctor"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Back to Doctor Dashboard
              </Link>
              {result.code === "ALREADY_COMPLETED" && result.studentId ? (
                <Link
                  href={`/doctor/patients/${result.studentId}`}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-r from-[#163E9C] to-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:from-[#133485] hover:to-[#1D4ED8]"
                >
                  View Patient History
                </Link>
              ) : null}
            </div>
          }
        />
      </AppShell>
    );
  }

  const { visit, student, previousVisits } = result;

  const serializedPreviousVisits: SerializedPreviousVisitItem[] =
    previousVisits.map((item) => ({
      id: item.id,
      reason: item.reason,
      status: item.status,
      createdAt: item.createdAt.toISOString(),
      completedAt: item.completedAt ? item.completedAt.toISOString() : null,
      doctor: item.doctor,
      medicalRecord: item.medicalRecord,
      prescriptions: item.prescriptions,
    }));

  return (
    <AppShell navItems={navItems} user={user} authStatus="authenticated">
      <div className="min-w-0 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/doctor"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:outline-blue-400"
          >
            <span aria-hidden="true">&larr;</span>
            <span>Back to Doctor Dashboard</span>
          </Link>

          <Link
            href={`/doctor/patients/${student.id}`}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#BFDBFE] bg-[#F0F6FF] px-4 text-sm font-semibold text-[#163E9C] transition-colors hover:bg-[#E0ECFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-blue-800/70 dark:bg-blue-950/60 dark:text-blue-200 dark:hover:bg-blue-900/60 dark:focus-visible:outline-blue-400"
          >
            Full Patient History
          </Link>
        </div>

        <Card accentColor="blue" className="min-w-0">
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <CardTitle className="text-xl break-words">
                  {student.firstName} {student.lastName}
                </CardTitle>
                <CardDescription className="mt-1 break-words">
                  ID: {student.studentId} &bull; {student.faculty} &bull;{" "}
                  {student.department} (Year {student.academicYear})
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Tag variant="info">{student.patientNumber}</Tag>
                <Tag variant="neutral">{student.sex}</Tag>
                <Tag variant="WITH_DOCTOR" />
              </div>
            </div>
          </CardHeader>

          <CardContent>
            <div className="rounded-xl border border-[#BFDBFE]/80 bg-white/80 p-3.5 dark:border-blue-900/50 dark:bg-slate-950/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#1E40AF] dark:text-blue-300">
                  Chief Complaint
                </p>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Arrived {formatArrivalTime(visit.createdAt)}
                </span>
              </div>
              <p className="mt-1 text-sm font-medium text-slate-900 break-words dark:text-slate-100">
                {visit.reason}
              </p>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <PreviousVisitsPanel
            previousVisits={serializedPreviousVisits}
            className="order-1 lg:order-2 lg:col-span-5"
          />

          <ConsultationForm
            visitId={visit.id}
            className="order-2 lg:order-1 lg:col-span-7"
          />
        </div>
      </div>
    </AppShell>
  );
}

export default function DoctorVisitConsultationPage({
  params,
}: {
  params: Promise<{ visitId: string }>;
}) {
  return (
    <Suspense fallback={<ConsultationPageSkeleton />}>
      <ConsultationPageContent params={params} />
    </Suspense>
  );
}
