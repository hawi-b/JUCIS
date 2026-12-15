import { Suspense } from "react";
import Link from "next/link";
import { getShellAuthState } from "@/lib/auth";
import { getNavItemsForRole } from "@/modules/navigation/nav";
import { getTodayQueue } from "@/modules/visits/visit.service";
import {
  DoctorQueueList,
  type DoctorQueueItem,
} from "@/modules/clinical/components/DoctorQueueList";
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

function formatTodayLabel(): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date());
}

function DoctorShellSkeleton() {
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
        <div className="h-64 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
      </div>
    </AppShell>
  );
}

async function DoctorDashboardContent() {
  const authState = await getShellAuthState();

  if (authState.status === "unauthenticated") {
    return (
      <AppShell navItems={[]} authStatus="unauthenticated">
        <EmptyState
          title="Sign in required"
          description="Use your Jimma University Clinic doctor account to access the consultation queue."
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
          description="Only Doctor staff are authorized to access the clinical consultation workspace."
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

  const queue = await getTodayQueue("DOCTOR");
  const rawItems = "items" in queue ? queue.items : [];
  const serializedItems: DoctorQueueItem[] = rawItems.map((item) => ({
    id: item.id,
    studentId: item.studentId,
    doctorId: item.doctorId,
    reason: item.reason,
    status: item.status,
    createdAt: item.createdAt.toISOString(),
    student: {
      id: item.student.id,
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
          aria-label="Doctor welcome banner"
          className="relative overflow-hidden rounded-2xl border border-white/80 bg-gradient-to-r from-[#E6F0FF] via-[#ECE8FF] to-[#E3EAFF] p-5 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-7 dark:border-slate-700 dark:from-[#172554] dark:via-[#1E1B4B] dark:to-[#1E293B]"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 break-words sm:text-3xl dark:text-white">
                  Welcome, {user.name}
                </h1>
                <Tag variant="info">DOCTOR</Tag>
              </div>
              <p className="text-sm text-slate-600 sm:text-base dark:text-slate-300">
                Review today&apos;s waiting queue, start consultations, and open
                patient clinical histories.
              </p>
            </div>

            <div className="inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-white/70 bg-white/75 px-4 py-2 text-sm font-medium text-slate-700 shadow-xs backdrop-blur-xs sm:self-auto dark:border-slate-600 dark:bg-slate-900/60 dark:text-slate-200">
              <span>{todayLabel}</span>
            </div>
          </div>
        </section>

        <section
          aria-label="Today's clinic metrics"
          className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
        >
          <Card accentColor="blue">
            <CardHeader className="pb-2">
              <CardDescription>Visits Today</CardDescription>
              <CardTitle className="text-2xl font-bold tabular-nums sm:text-3xl">
                {queue.counts.total}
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
                {queue.counts.waiting}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0 text-xs text-slate-500 dark:text-slate-400">
              Ready for consultation
            </CardContent>
          </Card>

          <Card accentColor="purple">
            <CardHeader className="pb-2">
              <CardDescription>With Doctor</CardDescription>
              <CardTitle className="text-2xl font-bold tabular-nums sm:text-3xl">
                {queue.counts.withDoctor}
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
                {queue.counts.completed}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0 text-xs text-slate-500 dark:text-slate-400">
              Finished today
            </CardContent>
          </Card>
        </section>

        <section aria-label="Active patient queue" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Active Patient Queue
            </h2>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Ordered FIFO by arrival time
            </span>
          </div>

          <DoctorQueueList
            items={serializedItems}
            currentDoctorId={user.id}
          />
        </section>
      </div>
    </AppShell>
  );
}

export default function DoctorDashboardPage() {
  return (
    <Suspense fallback={<DoctorShellSkeleton />}>
      <DoctorDashboardContent />
    </Suspense>
  );
}
