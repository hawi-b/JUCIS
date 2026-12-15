import { Suspense } from "react";
import Link from "next/link";
import { getShellAuthState } from "@/lib/auth";
import { getNavItemsForRole } from "@/modules/navigation/nav";
import { listAuditLogs, listUsers } from "@/modules/admin/admin.service";
import {
  AdminDashboardClient,
  type ClientAdminUser,
  type ClientPaginatedAuditLogs,
} from "@/modules/admin/components/AdminDashboardClient";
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

function AdminShellSkeleton() {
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
        <div className="h-72 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
      </div>
    </AppShell>
  );
}

async function AdminDashboardContent() {
  const authState = await getShellAuthState();

  if (authState.status === "unauthenticated") {
    return (
      <AppShell navItems={[]} authStatus="unauthenticated">
        <EmptyState
          title="Sign in required"
          description="Use your Jimma University Clinic administrator account to manage staff accounts and view audit logs."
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

  if (user.role !== "ADMIN") {
    return (
      <AppShell navItems={navItems} user={user} authStatus="authenticated">
        <ErrorState
          title="Access denied"
          description="Only Clinic Administrators are authorized to access staff management and audit logs."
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

  const [rawUsers, auditResult] = await Promise.all([
    listUsers(),
    listAuditLogs({ page: 1, pageSize: 25 }),
  ]);

  const initialUsers: ClientAdminUser[] = rawUsers.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  }));

  const initialAuditLogs: ClientPaginatedAuditLogs = auditResult.ok
    ? {
        items: auditResult.data.items.map((entry) => ({
          id: entry.id,
          userId: entry.userId,
          action: entry.action,
          resourceType: entry.resourceType,
          resourceId: entry.resourceId,
          createdAt: entry.createdAt.toISOString(),
          user: entry.user
            ? {
                id: entry.user.id,
                name: entry.user.name,
                email: entry.user.email,
                role: entry.user.role,
              }
            : null,
        })),
        total: auditResult.data.total,
        page: auditResult.data.page,
        pageSize: auditResult.data.pageSize,
        totalPages: auditResult.data.totalPages,
      }
    : {
        items: [],
        total: 0,
        page: 1,
        pageSize: 25,
        totalPages: 1,
      };

  const todayLabel = formatTodayLabel();

  return (
    <AppShell navItems={navItems} user={user} authStatus="authenticated">
      <div className="min-w-0 space-y-6">
        <section
          aria-label="Admin welcome banner"
          className="relative overflow-hidden rounded-2xl border border-white/80 bg-gradient-to-r from-[#E6F0FF] via-[#ECE8FF] to-[#E3EAFF] p-5 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-7 dark:border-slate-700 dark:from-[#172554] dark:via-[#1E1B4B] dark:to-[#1E293B]"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 break-words sm:text-3xl dark:text-white">
                  Welcome, {user.name}
                </h1>
                <Tag variant="info">ADMIN</Tag>
              </div>
              <p className="text-sm text-slate-600 sm:text-base dark:text-slate-300">
                Manage clinic staff accounts and review system audit trails.
              </p>
            </div>

            <div className="inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-white/70 bg-white/75 px-4 py-2 text-sm font-medium text-slate-700 shadow-xs backdrop-blur-xs sm:self-auto dark:border-slate-600 dark:bg-slate-900/60 dark:text-slate-200">
              <span>{todayLabel}</span>
            </div>
          </div>
        </section>

        <AdminDashboardClient
          currentAdminId={user.id}
          initialUsers={initialUsers}
          initialAuditLogs={initialAuditLogs}
        />
      </div>
    </AppShell>
  );
}

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={<AdminShellSkeleton />}>
      <AdminDashboardContent />
    </Suspense>
  );
}
