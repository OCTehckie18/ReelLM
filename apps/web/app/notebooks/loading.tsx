import { PageLoading, Skeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <PageLoading label="Loading your notebooks">
      <Skeleton className="h-10 w-72" />
      <Skeleton className="mt-3 h-5 w-96 max-w-full" />
      <Skeleton className="mt-8 h-52 w-full !rounded-[var(--radius-card)]" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-32 !rounded-[var(--radius-card)]" />
        ))}
      </div>
    </PageLoading>
  );
}
