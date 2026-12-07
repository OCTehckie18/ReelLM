import { PageLoading, Skeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <PageLoading label="Loading settings">
      <Skeleton className="h-10 w-48" />
      <Skeleton className="mt-8 h-28 w-full max-w-3xl !rounded-[var(--radius-card)]" />
      <Skeleton className="mt-6 h-44 w-full max-w-3xl !rounded-[var(--radius-card)]" />
    </PageLoading>
  );
}
