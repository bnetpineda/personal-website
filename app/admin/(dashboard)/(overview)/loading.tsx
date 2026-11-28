import { Skeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "../../_components/shell";

/**
 * The Overview's shape while it loads: its header, the headline numbers, then the three columns. Phones
 * show the app bar's "Overview", then the net worth hero and the month's card (the income estimate is a line
 * inside it there), then the open sections under it.
 */
export default function Loading() {
  return (
    <>
      <AdminHeader wide title={<p className="truncate font-display text-xl leading-none uppercase">Overview</p>}>
        <Skeleton className="h-9 w-64" />
      </AdminHeader>
      <main id="main-content" tabIndex={-1} role="status" aria-label="Loading" className="mx-auto mb-safe flex w-full max-w-screen-2xl flex-1 flex-col gap-3 px-4 pt-4 pb-4 max-lg:gap-4 xl:min-h-0">
        <div className="grid grid-cols-2 gap-3 max-lg:gap-4 md:grid-cols-4 xl:grid-cols-6">
          <Skeleton className="col-span-2 h-36 sm:h-32 md:col-span-4 xl:col-span-2 xl:h-44" />
          <Skeleton className="col-span-2 h-72 sm:hidden" />
          <Skeleton className="hidden h-44 sm:col-span-1 sm:block" />
          <Skeleton className="hidden h-44 sm:block" />
          <Skeleton className="hidden h-44 sm:block" />
          <Skeleton className="hidden h-44 sm:block" />
        </div>
        <div className="grid grid-cols-1 gap-3 max-lg:gap-4 md:grid-cols-2 xl:min-h-0 xl:flex-1 xl:grid-cols-12 xl:grid-rows-1">
          <Skeleton className="h-72 xl:col-span-3 xl:h-auto" />
          <Skeleton className="h-96 md:col-span-2 xl:col-span-6 xl:h-auto" />
          <div className="contents xl:col-span-3 xl:flex xl:flex-col xl:gap-3">
            <Skeleton className="h-56 xl:h-2/5" />
            <Skeleton className="h-56 md:col-span-2 xl:h-auto xl:flex-1" />
          </div>
        </div>
      </main>
    </>
  );
}
