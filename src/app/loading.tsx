/**
 * Next.js App Router streaming skeleton matching the solid-surface `#F8FAFC`/`#FFFFFF`
 * 12-column layout in `DESIGN_SPEC.md` with polite screen-reader announcement.
 */
export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading AirWatch India dashboard"
      className="min-h-screen bg-[#F8FAFC] text-[#0F172A]"
    >
      <div className="h-16 border-b border-[#E2E8F0] bg-[#FFFFFF]" />
      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
        <div className="grid grid-cols-12 gap-5">
          <div className="col-span-12 space-y-5 lg:col-span-5">
            <div className="h-64 animate-pulse rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF]" />
            <div className="h-[260px] animate-pulse rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] lg:h-[320px]" />
          </div>
          <div className="col-span-12 space-y-4 lg:col-span-7">
            <div className="h-20 animate-pulse rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF]" />
            <div className="h-96 animate-pulse rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF]" />
          </div>
        </div>
      </main>
      <span className="sr-only">Loading live air quality telemetry and guidance...</span>
    </div>
  );
}
