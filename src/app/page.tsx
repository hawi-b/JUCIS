import { Suspense } from "react";
import Link from "next/link";
import { getShellAuthState } from "@/lib/auth";
import { getNavItemsForRole } from "@/modules/navigation/nav";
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

function HomeShellSkeleton() {
  return (
    <AppShell navItems={[]} authStatus="unauthenticated">
      <div className="space-y-6 animate-pulse">
        <div className="h-32 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
        <div className="h-44 rounded-2xl bg-white/70 dark:bg-slate-800/60" />
      </div>
    </AppShell>
  );
}

async function HomeContent() {
  const authState = await getShellAuthState();

  if (authState.status === "unauthenticated") {
    return (
      <AppShell navItems={[]} authStatus="unauthenticated">
        <EmptyState
          title="Sign in to JUCIS"
          description="Use your Jimma University Clinic staff account to access reception, clinical consultations, or administration."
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
  const todayLabel = formatTodayLabel();

  return (
    <AppShell navItems={navItems} user={user} authStatus="authenticated">
      <div className="space-y-6">
        <section
          aria-label="Welcome banner"
          className="relative overflow-hidden rounded-2xl border border-white/80 bg-gradient-to-r from-[#E6F0FF] via-[#ECE8FF] to-[#E3EAFF] p-6 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-8 dark:border-slate-700 dark:from-[#172554] dark:via-[#1E1B4B] dark:to-[#1E293B]"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                  Welcome, {user.name}
                </h1>
                <Tag variant="info">{user.role}</Tag>
              </div>
              <p className="text-sm text-slate-600 sm:text-base dark:text-slate-300">
                Select your clinic workspace below to begin.
              </p>
            </div>

            <div className="inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-white/70 bg-white/75 px-4 py-2 text-sm font-medium text-slate-700 shadow-xs backdrop-blur-xs sm:self-auto dark:border-slate-600 dark:bg-slate-900/60 dark:text-slate-200">
              <svg
                className="h-4 w-4 text-[#2563EB] dark:text-blue-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <path d="M16 2v4M8 2v4M3 10h18" />
              </svg>
              <span>{todayLabel}</span>
            </div>
          </div>
        </section>

        <section
          aria-label="Available workspaces"
          className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
        >
          {navItems.map((item) => (
            <Card key={item.href} accentColor="blue">
              <CardHeader>
                <CardTitle>{item.label} Workspace</CardTitle>
                <CardDescription>{item.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href={item.href}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#163E9C] to-[#2563EB] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:from-[#133485] hover:to-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400"
                >
                  Open {item.label}
                </Link>
              </CardContent>
            </Card>
          ))}
        </section>
      </div>
    </AppShell>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<HomeShellSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}
