"use client";

import { PortfolioError } from "../../_components/error-state";

/** Holdings failed to load: the Portfolio tabs stay, so the other views are one tap away. */
export default function HoldingsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <PortfolioError view="holdings" error={error} retry={retry} />;
}
