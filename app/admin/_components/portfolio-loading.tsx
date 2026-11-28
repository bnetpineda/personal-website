import { Skeleton } from "@/components/ui/skeleton";
import { PortfolioSections } from "./admin-nav";

/**
 * While a Portfolio view loads: its tabs stay where they were (the new one already marked), so switching
 * views never makes the bar vanish or jump. The space above them matches PageHeader's (the title sticker
 * from lg; nothing below lg, where the app bar has the title and the tabs sit flush under it), then placeholders,
 * 16px apart below lg like the cards they stand for: from lg the row of tiles
 * and a panel; below lg the hero, the card under it and a list, as the phone's views open.
 */
export function PortfolioLoading() {
  return (
    <>
      <div className="mb-6 max-lg:mb-0">
        <Skeleton className="h-12 w-56 max-lg:hidden" />
      </div>
      <PortfolioSections />
      <div role="status" aria-label="Loading" className="flex flex-col gap-6 max-lg:gap-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Skeleton className="h-24 max-lg:h-28" />
          <Skeleton className="h-24 max-lg:h-28" />
          <Skeleton className="h-24 max-lg:hidden" />
        </div>
        <Skeleton className="h-72" />
      </div>
    </>
  );
}
