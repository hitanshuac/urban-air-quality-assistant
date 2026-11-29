"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";

interface ErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Next.js App Router accessible error boundary providing a clean solid-surface
 * recovery prompt without exposing stack traces or internal runtime details.
 */
export default function ErrorBoundary({ error, reset }: ErrorBoundaryProps) {
  return (
    <main
      role="alert"
      className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-12 text-[#0F172A]"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#FECACA] bg-[#FFFFFF] p-6 text-center">
        <div className="mx-auto grid h-11 w-11 place-items-center rounded-full border border-[#FCA5A5] bg-[#FEE2E2] text-[#7F1D1D]">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-lg font-bold text-[#0F172A]">Something went wrong loading AirWatch India</h1>
        <p className="mt-2 text-xs leading-relaxed text-[#475569]">
          Live environmental telemetry or advice could not be rendered cleanly. Please retry below.
        </p>
        {error.digest && (
          <p className="mt-2 text-[11px] font-medium text-[#64748B] tabular-nums">
            Reference: {error.digest}
          </p>
        )}
        <button
          type="button"
          onClick={reset}
          className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#1E40AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry Dashboard
        </button>
      </div>
    </main>
  );
}
