import * as React from "react";
import Link from "next/link";
import { SignOutButton } from "@clerk/nextjs";
import type { NavItem } from "@/modules/navigation/nav";
import { RoleNav } from "./RoleNav";

export interface AppShellUser {
  id: string;
  name: string;
  role: string;
}

export interface AppShellProps {
  navItems: readonly NavItem[];
  user?: AppShellUser | null;
  authStatus?: "authenticated" | "unauthenticated" | "forbidden";
  children: React.ReactNode;
}

export function AppShell({
  navItems,
  user = null,
  authStatus = user ? "authenticated" : "unauthenticated",
  children,
}: AppShellProps) {
  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden bg-gradient-to-b from-[#F4F7FC] to-[#EEF3FB] text-slate-900 dark:from-[#0B1120] dark:to-[#0F172A] dark:text-slate-100">
      <header className="w-full bg-gradient-to-r from-[#163E9C] to-[#2563EB] text-white shadow-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-3 rounded-xl px-1.5 py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25"
              aria-hidden="true"
            >
              <svg
                className="h-6 w-6 text-white"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 3l7 3v5c0 4.97-3.05 9.18-7 10.5C8.05 20.18 5 15.97 5 11V6l7-3z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 8.5v5m-2.5-2.5h5"
                />
              </svg>
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-lg font-bold tracking-tight text-white">
                JUCIS
              </span>
              <span className="text-xs font-medium text-blue-100/90">
                Jimma University Clinic
              </span>
            </span>
          </Link>

          <div className="flex flex-wrap items-center gap-2 rounded-full bg-white/15 p-1 backdrop-blur-xs">
            <React.Suspense fallback={null}>
              <RoleNav items={navItems} />
            </React.Suspense>
            {authStatus === "authenticated" && user ? (
              <div className="flex items-center gap-1.5 pl-2">
                <span className="hidden sm:inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white">
                  {user.name}
                </span>
                <SignOutButton redirectUrl="/sign-in">
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center rounded-full px-3.5 text-sm font-medium text-white/90 transition-colors hover:bg-white/15 hover:text-white cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    Sign out
                  </button>
                </SignOutButton>
              </div>
            ) : authStatus === "forbidden" ? (
              <SignOutButton redirectUrl="/sign-in">
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center rounded-full px-3.5 text-sm font-medium text-white/90 transition-colors hover:bg-white/15 hover:text-white cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  Sign out
                </button>
              </SignOutButton>
            ) : (
              <Link
                href="/sign-in"
                className="inline-flex min-h-11 items-center rounded-full bg-white/20 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {children}
      </main>
    </div>
  );
}
