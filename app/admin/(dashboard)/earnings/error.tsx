"use client";

import { PortfolioError } from "../../_components/error-state";

/** Earnings failed to load: the Portfolio tabs stay, so the other views are one tap away. */
export default function EarningsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <PortfolioError view="earnings" error={error} retry={retry} />;
}
