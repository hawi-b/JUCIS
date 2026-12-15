import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center overflow-x-hidden bg-gradient-to-b from-[#F4F7FC] to-[#EEF3FB] px-4 py-8 text-slate-900 dark:from-[#0B1120] dark:to-[#0F172A] dark:text-slate-100">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div
            className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#163E9C] to-[#2563EB] text-white shadow-md"
            aria-hidden="true"
          >
            <svg
              className="h-7 w-7"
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
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              JUCIS Staff Sign In
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Jimma University Clinic Information System
            </p>
          </div>
        </div>

        <div className="flex justify-center">
          <Suspense
            fallback={
              <div className="h-96 w-full animate-pulse rounded-2xl border border-slate-200/80 bg-white/70 dark:border-slate-800 dark:bg-slate-900/70" />
            }
          >
            <SignIn
              appearance={{
                elements: {
                  rootBox: "w-full",
                  card: "w-full rounded-2xl border border-slate-200/80 shadow-[0_8px_24px_rgba(15,23,42,0.06)] dark:border-slate-800",
                  formButtonPrimary:
                    "min-h-11 rounded-xl bg-gradient-to-r from-[#163E9C] to-[#2563EB] text-sm font-semibold hover:from-[#133485] hover:to-[#1D4ED8]",
                },
              }}
            />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
