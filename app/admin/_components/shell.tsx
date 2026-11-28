"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { Toggle } from "@/components/ui/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AddEntryAnywhere } from "./add-entry";
import { BottomNav, MoreMenu, SideNav } from "./admin-nav";
import { CommandButton, useCommandShortcut } from "./command-button";
import { NeedsYouAnywhere } from "./needs-you-anywhere";
import { pageFrame, PRIVACY_COOKIE } from "./nav";
import { PrivacyHiddenContext } from "./privacy";

interface AdminUi {
  privacy: { hidden: boolean; toggle: () => void };
  /** How many alerts are waiting in Needs you. */
  alerts: number;
  /** Opens the ⌘K menu. */
  openCommand: () => void;
}

const AdminUiContext = createContext<AdminUi | null>(null);

// cmdk and the menu's commands load on first open (or when the pointer reaches the button).
const CommandMenu = dynamic(() => import("./command-menu").then((m) => m.CommandMenu), { ssr: false });

export function useAdminUi(): AdminUi {
  const ui = useContext(AdminUiContext);
  if (!ui) throw new Error("useAdminUi must be used inside <Shell>");
  return ui;
}

/**
 * Dashboard frame: the main navigation (a rail on wide screens; below lg a bottom bar with Add raised in
 * its middle), then the page. `data-private` blurs every <Money> (group-data-[private=true]/shell). Pages
 * get the shared header and main; the Overview (/admin) renders its own, because its header carries the
 * month and its actions. On wide screens the Overview fills exactly one viewport and its panels scroll on
 * their own; every other page scrolls normally. Below lg the page keeps clear of the bottom bar and of
 * Add's circle rising above it, so its last line can always be scrolled into view.
 */
export function Shell({ initialPrivate, alerts, children }: { initialPrivate: boolean; alerts: number; children: ReactNode }) {
  const [hidden, setHidden] = useState(initialPrivate);
  const [commandOpen, setCommandOpen] = useState(false);
  // Mounted from the first open on, so closing keeps its focus handling and the next open is instant.
  const [commandUsed, setCommandUsed] = useState(false);
  const overview = usePathname() === "/admin";
  const openCommand = useCallback(() => { setCommandUsed(true); setCommandOpen(true); }, []);
  const toggleCommand = useCallback(() => { setCommandUsed(true); setCommandOpen((open) => !open); }, []);
  useCommandShortcut(toggleCommand);

  const toggle = () => {
    const next = !hidden;
    document.cookie = `${PRIVACY_COOKIE}=${next ? "1" : "0"}; path=/admin; max-age=31536000; samesite=lax`;
    setHidden(next);
  };
  const privacy = { hidden, toggle };

  return (
    <AdminUiContext.Provider value={{ privacy, alerts, openCommand }}>
      <PrivacyHiddenContext.Provider value={hidden}>
      <a href="#main-content" className="sr-only rounded-md border-2 border-border bg-background px-4 py-2 text-foreground focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50">Skip to content</a>
      <SideNav />
      {/* Shorter than 800px, the Overview scrolls as a page instead of squeezing its panels. Below lg: room for the bottom bar (4rem) and Add's circle above it. */}
      <div data-private={hidden} className={cn("group/shell flex min-h-svh flex-col pb-20 lg:pb-0 lg:pl-20", overview && "xl:h-svh xl:min-h-200")}>
        {overview ? (
          children
        ) : (
          <>
            <AdminHeader />
            <main id="main-content" tabIndex={-1} className="mx-auto mb-safe w-full max-w-6xl flex-1 px-4 pt-6 pb-8 max-lg:pt-4 lg:pb-12">
              {children}
            </main>
          </>
        )}
      </div>
      <BottomNav />
      {commandUsed && <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} privacy={privacy} />}
      <Toaster />
      </PrivacyHiddenContext.Provider>
    </AdminUiContext.Provider>
  );
}

/** Portals don't inherit the shell's privacy state, so read-only amounts in a sheet sit inside one of these. */
export function PrivateRegion({ children }: { children: ReactNode }) {
  const { hidden } = useAdminUi().privacy;
  return <div data-private={hidden} className="group/shell">{children}</div>;
}

/** From lg the header's eye; phones have Hide amounts in More (a labelled switch, two taps away). */
function PrivacyToggle() {
  const { hidden, toggle } = useAdminUi().privacy;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* One name, with the pressed state saying whether it is on: "Hide amounts, pressed". */}
        <Toggle size="bar" pressed={hidden} onPressedChange={toggle} aria-label="Hide amounts" className="max-lg:hidden">
          {hidden ? <EyeOff /> : <Eye />}
        </Toggle>
      </TooltipTrigger>
      <TooltipContent>{hidden ? "Show amounts" : "Hide amounts"}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The frame's top bar. From lg: the brand (until the rail takes over), search and the global
 * controls, with the page's own controls (the Overview's month and actions) in the same row on wide
 * screens and a second row at lg. Below lg it is one 56px row that stays put on every page: the page's
 * title (with a back arrow on a page under another; on the Overview its `title`, the month), then the
 * same three icons in the same order everywhere: Needs you, Search, More (⋯, which holds Hide amounts).
 * Add is the bottom bar's centre item: its trigger is rendered here (so it is one element at every
 * width) and fixed over the bar's middle slot below lg; the header's layer (z-40) is above the bar's.
 *
 * The Overview passes its preloaded `needsYou`, `sync` and `add`; other pages get NeedsYouAnywhere and
 * AddEntryAnywhere, which load their data when opened. In dark mode below lg its rule is the cards' outline tone
 * (`--border` there), so the frame is no brighter than the content. Things that stick under it use `top-app-bar` /
 * `top-sticky`.
 */
export function AdminHeader({ wide = false, title, searching = false, needsYou, sync, add, children }: {
  wide?: boolean;
  /** Below lg, the app bar's title in place of the wordmark (the Overview's month, a button opening the months). */
  title?: ReactNode;
  /** The page is a search's results: below lg the bar drops its own search icon (one way to search, one way back). */
  searching?: boolean;
  needsYou?: ReactNode;
  /** Shown from lg only: the phone's bar keeps to three icons. */
  sync?: ReactNode;
  add?: ReactNode;
  /** The page's own controls (the Overview's month): from lg only. */
  children?: ReactNode;
}) {
  const { openCommand, alerts, privacy } = useAdminUi();
  const pathname = usePathname();
  const frame = children || title ? null : pageFrame(pathname);

  return (
    <header className={cn("top-0 z-40 border-b-2 border-border bg-background pt-safe max-lg:sticky", children ? "xl:sticky" : "sticky")}>
      <div
        className={cn(
          "mx-auto flex flex-wrap items-center gap-x-4 gap-y-2 px-4 max-lg:h-14 max-lg:flex-nowrap max-lg:gap-x-1 max-lg:py-0 max-lg:pr-1",
          wide ? "max-w-screen-2xl" : "max-w-6xl",
          children ? "py-2 xl:min-h-14 xl:flex-nowrap xl:py-1" : "min-h-14 py-2",
          frame?.parent && "max-lg:pl-1"
        )}
      >
        {title && <div className="order-1 flex min-w-0 items-center lg:hidden">{title}</div>}
        {frame ? (
          <div className="order-1 flex min-w-0 items-center gap-1 lg:hidden">
            {frame.parent && (
              <Button asChild variant="bar" size="bar">
                <Link href={frame.parent.href} aria-label={`Back to ${frame.parent.label}`}>
                  <ArrowLeft />
                </Link>
              </Button>
            )}
            <p className="truncate font-display text-xl leading-none uppercase">{frame.title}</p>
          </div>
        ) : (
          <Link href="/admin" className={cn("order-1 flex shrink-0 items-baseline gap-2 font-display text-lg max-lg:min-h-11 max-lg:items-center", children ? "xl:hidden" : "lg:hidden", title && "max-lg:hidden")}>
            <span>
              bnetpineda<span className="rounded-sm bg-primary px-1 text-primary-foreground">.dev</span>
            </span>
          </Link>
        )}
        <div className={cn("order-2 ml-auto flex items-center gap-1 xl:order-3", children && "max-lg:order-3 max-lg:ml-0")}>
          {/* Always there (a quiet bell when nothing needs you), so the icons keep their places on every page. */}
          {!children && <NeedsYouAnywhere alerts={alerts} />}
          {!children && <AddEntryAnywhere />}
          <span className={cn("contents", searching && "max-lg:hidden")}>
            <CommandButton onOpen={openCommand} />
          </span>
          <PrivacyToggle />
          <MoreMenu privacy={privacy} />
        </div>
        {children && (
          // Below lg this row dissolves into the bar: the month is the bar's title, Needs you joins the icons
          // and Add takes the bottom bar's centre (both are the same elements at every size, so focus returns to them).
          <div className="order-3 flex w-full flex-wrap items-center gap-2 xl:order-2 xl:w-auto xl:flex-1 max-lg:contents">
            <div className="contents max-lg:hidden">{children}</div>
            <div className="ml-auto flex items-center gap-2 max-lg:contents">
              {needsYou && <div className="max-lg:order-2 max-lg:ml-auto lg:contents">{needsYou}</div>}
              {sync && <div className="hidden lg:block">{sync}</div>}
              {add}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
