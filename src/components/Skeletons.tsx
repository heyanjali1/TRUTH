import React from "react";

export function SkeletonBlock({
  className = "",
  ariaHidden = true,
}: {
  className?: string;
  ariaHidden?: boolean;
}) {
  return (
    <div
      className={`irei-skel ${className}`}
      aria-hidden={ariaHidden ? "true" : undefined}
    />
  );
}

export function ProfileSheetSkeleton() {
  return (
    <div className="mt-5 space-y-5" role="status" aria-label="Loading profile details">
      <span className="sr-only">Loading profile details</span>
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <SkeletonBlock className="h-7 w-52 rounded-lg" />
          <SkeletonBlock className="h-5 w-36 rounded-full" />
        </div>
        <SkeletonBlock className="h-4 w-64 rounded-md" />
        <SkeletonBlock className="h-3.5 w-44 rounded-md" />
        <div className="flex gap-1.5 pt-1">
          <SkeletonBlock className="h-5 w-24 rounded-full" />
          <SkeletonBlock className="h-5 w-32 rounded-full" />
        </div>
      </div>

      <SkeletonBlock className="h-4 w-72 rounded-md" />

      <div className="grid grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="irei-card p-3.5 space-y-2">
            <SkeletonBlock className="h-3 w-16 rounded" />
            <SkeletonBlock className="h-8 w-20 rounded-md" />
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <SkeletonBlock className="h-4 w-36 rounded" />
          <SkeletonBlock className="h-3 w-20 rounded" />
        </div>
        <SkeletonBlock className="h-[145px] w-full rounded-xl" />
      </div>
    </div>
  );
}

export function ResearcherWorksSkeleton() {
  return (
    <div className="divide-y divide-[var(--border)]" role="status" aria-label="Loading indexed publications">
      <span className="sr-only">Loading indexed publications</span>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="py-3.5 space-y-2">
          <div className="flex items-start justify-between gap-4">
            <SkeletonBlock className="h-4 w-4/5 rounded" />
            <SkeletonBlock className="h-5 w-20 rounded-full shrink-0" />
          </div>
          <div className="flex flex-wrap gap-2">
            <SkeletonBlock className="h-3.5 w-40 rounded" />
            <SkeletonBlock className="h-3.5 w-14 rounded-full" />
            <SkeletonBlock className="h-3.5 w-12 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function FieldsPageSkeleton() {
  return (
    <div className="space-y-8" role="status" aria-label="Loading research fields">
      <span className="sr-only">Loading research fields</span>
      <div className="space-y-2">
        <SkeletonBlock className="h-3.5 w-44 rounded" />
        <SkeletonBlock className="h-10 w-80 max-w-full rounded-lg" />
        <SkeletonBlock className="h-4 w-[520px] max-w-full rounded" />
      </div>

      <div className="space-y-4">
        <SkeletonBlock className="h-4 w-40 rounded" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="irei-card p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <SkeletonBlock className="h-5 w-44 rounded" />
                <SkeletonBlock className="h-7 w-12 rounded-full shrink-0" />
              </div>
              <div className="flex flex-wrap gap-1.5">
                <SkeletonBlock className="h-5 w-32 rounded-full" />
                <SkeletonBlock className="h-5 w-28 rounded-full" />
                <SkeletonBlock className="h-5 w-24 rounded-full" />
              </div>
              <div className="space-y-2 pt-2 border-t border-[var(--border)]">
                <div className="flex justify-between">
                  <SkeletonBlock className="h-3 w-16 rounded" />
                  <SkeletonBlock className="h-4 w-14 rounded" />
                </div>
                <SkeletonBlock className="h-2 w-full rounded-full" />
                <div className="flex justify-between pt-1">
                  <SkeletonBlock className="h-3.5 w-20 rounded" />
                  <SkeletonBlock className="h-3.5 w-20 rounded" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function TablePageSkeleton({
  hasFormulaCard = false,
  hasBanner = true,
}: {
  hasFormulaCard?: boolean;
  hasBanner?: boolean;
}) {
  return (
    <div className="space-y-6" role="status" aria-label="Loading table view">
      <span className="sr-only">Loading table view</span>
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2">
          <SkeletonBlock className="h-5 w-52 rounded-full" />
          <SkeletonBlock className="h-10 w-96 max-w-full rounded-lg" />
          <SkeletonBlock className="h-4 w-[480px] max-w-full rounded" />
        </div>
        {hasFormulaCard && <SkeletonBlock className="h-9 w-72 rounded-full" />}
      </div>

      {hasFormulaCard && (
        <div className="irei-card p-5 space-y-2.5">
          <SkeletonBlock className="h-2.5 w-full rounded-full" />
          <SkeletonBlock className="h-4 w-80 max-w-full rounded" />
          <SkeletonBlock className="h-3.5 w-full rounded" />
        </div>
      )}

      {hasBanner && (
        <div className="irei-card p-4 space-y-2">
          <SkeletonBlock className="h-4 w-56 rounded" />
          <SkeletonBlock className="h-3.5 w-full rounded" />
        </div>
      )}

      <div className="irei-card p-4 sm:p-5 space-y-4">
        <div className="flex gap-2.5">
          <SkeletonBlock className="h-10 flex-1 rounded-full" />
          <SkeletonBlock className="h-10 w-24 rounded-full" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <SkeletonBlock key={i} className="h-9 w-full rounded-full" />
          ))}
        </div>
      </div>

      <div className="irei-card overflow-hidden p-4 space-y-3">
        <SkeletonBlock className="h-9 w-full rounded-lg" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <SkeletonBlock key={i} className="h-12 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}

export function HomePageSkeleton() {
  return (
    <div className="space-y-12" role="status" aria-label="Loading India Research Excellence Index">
      <span className="sr-only">Loading India Research Excellence Index</span>
      <div className="irei-hero grid grid-cols-1 lg:grid-cols-12 gap-8 items-center p-6 sm:p-10">
        <div className="lg:col-span-5 space-y-5">
          <SkeletonBlock className="h-6 w-48 rounded-full" />
          <SkeletonBlock className="h-3.5 w-20 rounded" />
          <div className="space-y-2.5">
            <SkeletonBlock className="h-12 w-4/5 rounded-lg" />
            <SkeletonBlock className="h-12 w-3/5 rounded-lg" />
            <SkeletonBlock className="h-12 w-11/12 rounded-lg" />
          </div>
          <SkeletonBlock className="h-4 w-full rounded" />
          <SkeletonBlock className="h-24 w-full rounded-2xl" />
        </div>
        <div className="lg:col-span-7">
          <SkeletonBlock className="h-[440px] w-full rounded-[20px]" />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="irei-card p-5 space-y-2">
            <SkeletonBlock className="h-3 w-24 rounded" />
            <SkeletonBlock className="h-9 w-28 rounded-md" />
            <SkeletonBlock className="h-3 w-36 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function LandscapePageSkeleton() {
  return (
    <div className="space-y-8" role="status" aria-label="Loading landscape analytics">
      <span className="sr-only">Loading landscape analytics</span>
      <div className="space-y-2">
        <SkeletonBlock className="h-3.5 w-44 rounded" />
        <SkeletonBlock className="h-10 w-80 max-w-full rounded-lg" />
        <SkeletonBlock className="h-4 w-[500px] max-w-full rounded" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="irei-card p-6 space-y-3">
          <SkeletonBlock className="h-5 w-48 rounded" />
          <SkeletonBlock className="h-44 w-full rounded-xl" />
        </div>
        <div className="irei-card p-6 space-y-3">
          <SkeletonBlock className="h-5 w-48 rounded" />
          <SkeletonBlock className="h-44 w-full rounded-xl" />
        </div>
      </div>
      <div className="irei-card p-6 space-y-4">
        <SkeletonBlock className="h-6 w-52 rounded" />
        <SkeletonBlock className="h-[420px] w-full rounded-xl" />
      </div>
    </div>
  );
}

export function MethodologyPageSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading methodology">
      <span className="sr-only">Loading methodology</span>
      <div className="space-y-2">
        <SkeletonBlock className="h-5 w-44 rounded-full" />
        <SkeletonBlock className="h-10 w-96 max-w-full rounded-lg" />
        <SkeletonBlock className="h-4 w-[480px] max-w-full rounded" />
      </div>
      <div className="irei-card p-6 space-y-4">
        <SkeletonBlock className="h-6 w-64 rounded" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonBlock key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
      </div>
      <div className="irei-card p-6 space-y-3">
        <SkeletonBlock className="h-6 w-56 rounded" />
        <SkeletonBlock className="h-24 w-full rounded-xl" />
      </div>
    </div>
  );
}

export function RecognitionPageSkeleton() {
  return (
    <div className="space-y-8" role="status" aria-label="Loading recognition programme">
      <span className="sr-only">Loading recognition programme</span>
      <div className="space-y-2">
        <SkeletonBlock className="h-5 w-48 rounded-full" />
        <SkeletonBlock className="h-10 w-80 max-w-full rounded-lg" />
        <SkeletonBlock className="h-4 w-[500px] max-w-full rounded" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="irei-card p-5 space-y-2.5">
            <SkeletonBlock className="h-5 w-44 rounded" />
            <SkeletonBlock className="h-4 w-full rounded" />
            <SkeletonBlock className="h-3.5 w-3/4 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function DetailProfileSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading profile page">
      <span className="sr-only">Loading profile page</span>
      <SkeletonBlock className="h-4 w-56 rounded" />
      <div className="irei-card p-6 sm:p-8 flex flex-col lg:flex-row justify-between gap-6">
        <div className="space-y-3 flex-1">
          <SkeletonBlock className="h-6 w-56 rounded-full" />
          <SkeletonBlock className="h-10 w-72 max-w-full rounded-lg" />
          <SkeletonBlock className="h-4 w-80 max-w-full rounded" />
        </div>
        <SkeletonBlock className="h-28 w-full lg:w-72 rounded-2xl" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="irei-card p-4 space-y-2">
            <SkeletonBlock className="h-3 w-20 rounded" />
            <SkeletonBlock className="h-8 w-16 rounded-md" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="irei-card p-6 space-y-3">
          <SkeletonBlock className="h-5 w-48 rounded" />
          <SkeletonBlock className="h-44 w-full rounded-xl" />
        </div>
        <div className="irei-card p-6 space-y-3">
          <SkeletonBlock className="h-5 w-48 rounded" />
          <SkeletonBlock className="h-44 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function FooterSkeleton() {
  return (
    <footer
      className="border-t border-[var(--border)] bg-[var(--white)] py-8"
      aria-label="Loading footer"
    >
      <div className="max-w-[1280px] mx-auto px-4 sm:px-7 grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="space-y-2">
          <SkeletonBlock className="h-4 w-48 rounded" />
          <SkeletonBlock className="h-3.5 w-64 rounded" />
        </div>
        <div className="space-y-2">
          <SkeletonBlock className="h-4 w-32 rounded" />
          <SkeletonBlock className="h-3.5 w-52 rounded" />
        </div>
        <div className="space-y-2">
          <SkeletonBlock className="h-4 w-36 rounded" />
          <SkeletonBlock className="h-3.5 w-44 rounded" />
        </div>
      </div>
    </footer>
  );
}

export function AdminLoginSkeleton() {
  return (
    <div className="mx-auto max-w-md py-12" role="status" aria-label="Loading admin authentication">
      <span className="sr-only">Loading admin authentication</span>
      <div className="irei-card p-6 space-y-4">
        <SkeletonBlock className="h-6 w-48 rounded" />
        <SkeletonBlock className="h-10 w-full rounded-full" />
        <SkeletonBlock className="h-10 w-full rounded-full" />
      </div>
    </div>
  );
}
