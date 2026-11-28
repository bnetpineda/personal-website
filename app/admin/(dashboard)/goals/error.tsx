"use client";

import { PortfolioError } from "../../_components/error-state";

/** Goals failed to load: the Portfolio tabs stay, so the other views are one tap away. */
export default function GoalsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <PortfolioError view="goals" error={error} retry={retry} />;
}
