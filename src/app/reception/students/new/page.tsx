import { Suspense } from "react";
import Link from "next/link";
import { getShellAuthState } from "@/lib/auth";
import { getNavItemsForRole } from "@/modules/navigation/nav";
import { AppShell } from "@/components/shell/AppShell";
import { EmptyState, ErrorState } from "@/components/ui";
import { StudentRegistrationForm } from "@/modules/students/components/StudentRegistrationForm";

function RegistrationShellSkeleton() {
  return (
    <AppShell navItems={[]} authStatus="unauthenticated">
      <div className="mx-auto max-w-3xl space-y-6 animate-pulse">
        <div className="h-10 w-48 rounded-xl bg-white/70 dark:bg-slate-800/60" />
        <div className="h-96 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
      </div>
    </AppShell>
  );
}

async function StudentRegistrationContent() {
  const authState = await getShellAuthState();

  if (authState.status === "unauthenticated") {
    return (
      <AppShell navItems={[]} authStatus="unauthenticated">
        <EmptyState
          title="Sign in required"
          description="Use your Jimma University Clinic staff account to register students."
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

  if (user.role !== "RECEPTIONIST" && user.role !== "ADMIN") {
    return (
      <AppShell navItems={navItems} user={user} authStatus="authenticated">
        <ErrorState
          title="Access denied"
          description="Only Receptionist and Admin staff are authorized to register new students."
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

  return (
    <AppShell navItems={navItems} user={user} authStatus="authenticated">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Student Registration
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              First-time clinic registration and Patient Number assignment
            </p>
          </div>
          <Link
            href="/reception"
            className="inline-flex min-h-11 items-center rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            &larr; Reception Workspace
          </Link>
        </div>

        <StudentRegistrationForm
          canCreateVisit={user.role === "RECEPTIONIST"}
        />
      </div>
    </AppShell>
  );
}

export default function NewStudentPage() {
  return (
    <Suspense fallback={<RegistrationShellSkeleton />}>
      <StudentRegistrationContent />
    </Suspense>
  );
}
