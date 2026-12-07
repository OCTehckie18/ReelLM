import { PageLoading, Skeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <PageLoading label="Loading your notebook">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="mt-3 h-10 w-80 max-w-full" />
      <div className="mt-6 flex gap-2 border-b border-border pb-2">
        <Skeleton className="h-8 w-20" />
        <Skeleton className="h-8 w-20" />
        <Skeleton className="h-8 w-28" />
      </div>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
        <Skeleton className="mx-auto h-[min(85dvh,860px)] w-full max-w-[420px] !rounded-[var(--radius-card)]" />
        <Skeleton className="hidden h-40 !rounded-[var(--radius-card)] lg:block" />
      </div>
    </PageLoading>
  );
}
