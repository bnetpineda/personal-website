"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { Check, Copy, House, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { PortfolioSections } from "./admin-nav";
import { PageHeader } from "./ui";

/** Whether the browser says it's offline; on the server (and until hydrated) it isn't. */
function useOffline() {
  return useSyncExternalStore(
    (changed) => {
      window.addEventListener("online", changed);
      window.addEventListener("offline", changed);
      return () => {
        window.removeEventListener("online", changed);
        window.removeEventListener("offline", changed);
      };
    },
    () => !navigator.onLine,
    () => false
  );
}

/**
 * What a page shows when it fails to load: what failed, in a plain sentence (offline says so), a way to try again and
 * a way out. The error code (Next's digest, which matches the server log) sits behind a copy button, not on screen.
 * Phones: it sits in the middle of the empty page, its buttons on the page's 16px margins.
 */
export function ErrorState({
  error,
  retry,
  home = { href: "/admin", label: "Go to Overview" },
  title = "This page couldn't load",
  description = "Something went wrong while loading it. Try again, or go somewhere else and come back later.",
}: {
  error: Error & { digest?: string };
  retry: () => void;
  home?: { href: string; label: string };
  /** What failed: "Couldn't load your holdings". */
  title?: string;
  description?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const offline = useOffline();
  const code = error.digest;
  const copy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Empty role="alert" className="max-lg:-mx-2 max-lg:min-h-128">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{offline ? "You seem to be offline. Check your connection, then try again." : description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <div className="flex flex-wrap justify-center gap-2 max-sm:w-full max-sm:flex-col max-sm:items-stretch">
          <Button onClick={retry}>
            <RotateCcw /> Try again
          </Button>
          <Button asChild variant="outline">
            <Link href={home.href}>
              <House /> {home.label}
            </Link>
          </Button>
          {code && (
            <Button variant="ghost" onClick={copy} aria-label={copied ? "Error code copied" : "Copy error code"}>
              {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy error code"}
            </Button>
          )}
        </div>
        <span role="status" className="sr-only">{copied ? "Error code copied" : ""}</span>
      </EmptyContent>
    </Empty>
  );
}

const PORTFOLIO_VIEWS = {
  holdings: "your holdings",
  earnings: "your earnings",
  history: "your investment history",
  goals: "your goals",
} as const;

/**
 * A Portfolio view that failed to load: the page header and the Holdings / Earnings / History / Goals tabs stay where
 * they always are, so the other views are one tap away, and the error fills only this view's place, saying which
 * view failed.
 */
export function PortfolioError({ view, error, retry }: { view: keyof typeof PORTFOLIO_VIEWS; error: Error & { digest?: string }; retry: () => void }) {
  return (
    <>
      <PageHeader title="Portfolio" />
      <PortfolioSections />
      <ErrorState
        error={error}
        retry={retry}
        title={`Couldn't load ${PORTFOLIO_VIEWS[view]}`}
        description="The server couldn't get it just now. Try again, or open another view above."
      />
    </>
  );
}
