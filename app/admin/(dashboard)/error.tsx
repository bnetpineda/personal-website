"use client";

import { usePathname } from "next/navigation";
import { ErrorState } from "../_components/error-state";
import { pageFrame } from "../_components/nav";

/** A page that failed to load, by name ("Couldn't load Recurring"); the app bar and navigation stay around it. */
export default function AdminError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const frame = pageFrame(usePathname() ?? "");
  return <ErrorState error={error} retry={retry} title={frame ? `Couldn't load ${frame.title}` : undefined} />;
}
