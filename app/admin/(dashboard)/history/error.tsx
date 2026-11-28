"use client";

import { PortfolioError } from "../../_components/error-state";

/** History failed to load: the Portfolio tabs stay, so the other views are one tap away. */
export default function HistoryError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <PortfolioError view="history" error={error} retry={retry} />;
}
