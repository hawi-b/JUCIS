import { Suspense } from "react";
import Link from "next/link";
import { getShellAuthState } from "@/lib/auth";
import { getNavItemsForRole } from "@/modules/navigation/nav";
import { getPatientHistory } from "@/modules/clinical/clinical.service";
import { PatientHistoryView } from "@/modules/clinical/components/PatientHistoryView";
import { getStudentProfileById } from "@/modules/students/student.service";
import { StudentProfileView } from "@/modules/students/components/StudentProfileView";
import { AddToWaitingQueueForm } from "@/modules/visits/components/AddToWaitingQueueForm";
import { AppShell } from "@/components/shell/AppShell";
import { EmptyState, ErrorState } from "@/components/ui";

function StudentProfileSkeleton() {
  return (
    <AppShell navItems={[]} authStatus="unauthenticated">
      <div className="space-y-6 animate-pulse">
        <div className="h-11 w-44 rounded-xl bg-white/70 dark:bg-slate-800/60" />
        <div className="h-64 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
      </div>
    </AppShell>
  );
}

async function StudentProfileContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const authState = await getShellAuthState();

  if (authState.status === "unauthenticated") {
    return (
      <AppShell navItems={[]} authStatus="unauthenticated">
        <EmptyState
          title="Sign in required"
          description="Use your Jimma University Clinic staff account to view student profiles."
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
  const { id } = await params;

  if (user.role === "DOCTOR") {
    const result = await getPatientHistory(id);

    if (!result.ok) {
      return (
        <AppShell navItems={navItems} user={user} authStatus="authenticated">
          <ErrorState
            title={
              result.code === "NOT_FOUND"
                ? "Student record not found"
                : "Invalid student identifier"
            }
            description={result.error}
            action={
              <Link
                href="/doctor"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Back to Doctor Dashboard
              </Link>
            }
          />
        </AppShell>
      );
    }

    return (
      <AppShell navItems={navItems} user={user} authStatus="authenticated">
        <PatientHistoryView student={result.student} visits={result.visits} />
      </AppShell>
    );
  }

  const backHref = user.role === "ADMIN" ? "/admin" : "/reception";
  const backLabel =
    user.role === "ADMIN" ? "Admin Dashboard" : "Reception Dashboard";

  const result = await getStudentProfileById(id);

  if (!result.ok) {
    return (
      <AppShell navItems={navItems} user={user} authStatus="authenticated">
        <ErrorState
          title={
            result.code === "NOT_FOUND"
              ? "Student record not found"
              : "Invalid student identifier"
          }
          description={result.error}
          action={
            <Link
              href={backHref}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Back to {backLabel}
            </Link>
          }
        />
      </AppShell>
    );
  }

  return (
    <AppShell navItems={navItems} user={user} authStatus="authenticated">
      <div className="space-y-6">
        <StudentProfileView
          student={result.student}
          backHref={backHref}
          backLabel={backLabel}
        />
        {user.role === "RECEPTIONIST" ? (
          <AddToWaitingQueueForm
            studentId={result.student.id}
            patientNumber={result.student.patientNumber}
            studentName={`${result.student.firstName} ${result.student.lastName}`}
          />
        ) : null}
      </div>
    </AppShell>
  );
}

export default function StudentProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<StudentProfileSkeleton />}>
      <StudentProfileContent params={params} />
    </Suspense>
  );
}
