import { Suspense } from "react";
import Link from "next/link";
import { getShellAuthState } from "@/lib/auth";
import { getNavItemsForRole } from "@/modules/navigation/nav";
import { getTodayQueue } from "@/modules/visits/visit.service";
import {
  ReceptionDashboardClient,
  type ReceptionQueueItem,
} from "@/modules/visits/components/ReceptionDashboardClient";
import { AppShell } from "@/components/shell/AppShell";
import { EmptyState, ErrorState, Tag } from "@/components/ui";

function formatTodayLabel(): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date());
}

function ReceptionShellSkeleton() {
  return (
    <AppShell navItems={[]} authStatus="unauthenticated">
      <div className="space-y-6 animate-pulse">
        <div className="h-32 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <div className="h-28 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
          <div className="h-28 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
          <div className="h-28 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
          <div className="h-28 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-64 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
          <div className="h-64 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
        </div>
      </div>
    </AppShell>
  );
}

async function ReceptionDashboardContent() {
  const authState = await getShellAuthState();

  if (authState.status === "unauthenticated") {
    return (
      <AppShell navItems={[]} authStatus="unauthenticated">
        <EmptyState
          title="Sign in required"
          description="Use your Jimma University Clinic reception account to manage student check-ins and the waiting queue."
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

  if (user.role !== "RECEPTIONIST") {
    return (
      <AppShell navItems={navItems} user={user} authStatus="authenticated">
        <ErrorState
          title="Access denied"
          description="Only Receptionist staff are authorized to access the reception check-in dashboard."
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

  const queue = await getTodayQueue("RECEPTIONIST");
  const rawItems = "items" in queue ? queue.items : [];
  const serializedItems: ReceptionQueueItem[] = rawItems.map((item) => ({
    id: item.id,
    studentId: item.studentId,
    doctorId: item.doctorId,
    reason: item.reason,
    status: item.status,
    createdAt: item.createdAt.toISOString(),
    completedAt: item.completedAt ? item.completedAt.toISOString() : null,
    student: {
      id: item.student.id,
      studentId: item.student.studentId,
      patientNumber: item.student.patientNumber,
      firstName: item.student.firstName,
      lastName: item.student.lastName,
      sex: item.student.sex,
      faculty: item.student.faculty,
      department: item.student.department,
      academicYear: item.student.academicYear,
    },
    doctor: item.doctor
      ? {
          id: item.doctor.id,
          name: item.doctor.name,
        }
      : null,
  }));

  const todayLabel = formatTodayLabel();

  return (
    <AppShell navItems={navItems} user={user} authStatus="authenticated">
      <div className="min-w-0 space-y-6">
        <section
          aria-label="Reception welcome banner"
          className="relative overflow-hidden rounded-2xl border border-white/80 bg-gradient-to-r from-[#E6F0FF] via-[#ECE8FF] to-[#E3EAFF] p-5 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-7 dark:border-slate-700 dark:from-[#172554] dark:via-[#1E1B4B] dark:to-[#1E293B]"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 break-words sm:text-3xl dark:text-white">
                  Welcome, {user.name}
                </h1>
                <Tag variant="info">RECEPTIONIST</Tag>
              </div>
              <p className="text-sm text-slate-600 sm:text-base dark:text-slate-300">
                Find a student or check who is waiting.
              </p>
            </div>

            <div className="inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-white/70 bg-white/75 px-4 py-2 text-sm font-medium text-slate-700 shadow-xs backdrop-blur-xs sm:self-auto dark:border-slate-600 dark:bg-slate-900/60 dark:text-slate-200">
              <span>{todayLabel}</span>
            </div>
          </div>
        </section>

        <ReceptionDashboardClient
          initialCounts={queue.counts}
          initialItems={serializedItems}
        />
      </div>
    </AppShell>
  );
}

export default function ReceptionDashboardPage() {
  return (
    <Suspense fallback={<ReceptionShellSkeleton />}>
      <ReceptionDashboardContent />
    </Suspense>
  );
}
