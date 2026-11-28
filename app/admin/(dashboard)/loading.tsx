import { Skeleton } from "@/components/ui/skeleton";

/**
 * While a page loads: its title sticker (from lg; below lg the app bar already shows the title), its
 * headline tiles laid out the way StatCards lays them out (one column on phones), then its first panel.
 */
export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-6 max-lg:gap-4">
      <Skeleton className="h-12 w-56 max-lg:hidden" />
      <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1 lg:grid-cols-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24 sm:max-lg:col-span-2" />
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}
