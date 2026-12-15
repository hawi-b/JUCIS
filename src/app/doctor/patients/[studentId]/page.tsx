import { Suspense } from "react";
import Link from "next/link";
import { getShellAuthState } from "@/lib/auth";
import { getNavItemsForRole } from "@/modules/navigation/nav";
import { getPatientHistory } from "@/modules/clinical/clinical.service";
import { PatientHistoryView } from "@/modules/clinical/components/PatientHistoryView";
import { AppShell } from "@/components/shell/AppShell";
import { EmptyState, ErrorState } from "@/components/ui";

function PatientHistorySkeleton() {
  return (
    <AppShell navItems={[]} authStatus="unauthenticated">
      <div className="space-y-6 animate-pulse">
        <div className="h-11 w-44 rounded-xl bg-white/70 dark:bg-slate-800/60" />
        <div className="h-56 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
        <div className="h-48 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
      </div>
    </AppShell>
  );
}

async function PatientHistoryContent({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  const authState = await getShellAuthState();

  if (authState.status === "unauthenticated") {
    return (
      <AppShell navItems={[]} authStatus="unauthenticated">
        <EmptyState
          title="Sign in required"
          description="Use your Jimma University Clinic doctor account to view patient clinical history."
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
          description="Only Doctor staff are authorized to view patient clinical histories."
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

  const { studentId } = await params;
  const result = await getPatientHistory(studentId);

  if (!result.ok) {
    return (
      <AppShell navItems={navItems} user={user} authStatus="authenticated">
        <ErrorState
          title={
            result.code === "NOT_FOUND"
              ? "Patient record not found"
              : "Invalid patient identifier"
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

export default function DoctorPatientHistoryPage({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  return (
    <Suspense fallback={<PatientHistorySkeleton />}>
      <PatientHistoryContent params={params} />
    </Suspense>
  );
}
