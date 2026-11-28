"use client";

import { useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleUserRound, Download, Ellipsis, EyeOff, House, Landmark, LogOut, MonitorSmartphone, Moon, Receipt, Repeat, Tags, Upload, Wallet, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { RowButton, RowLink } from "@/components/ui/row-link";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { SwitchIndicator } from "@/components/ui/switch";
import { useTheme } from "@/components/theme-provider";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { logout } from "../_actions/auth";
import { isBarActive, isNavActive, NAV_DESTINATIONS, PORTFOLIO_SECTIONS, SECONDARY_DESTINATIONS } from "./nav";
import { RestoreBackup } from "./restore-backup";
import { SignOutEverywhere } from "./sign-out-everywhere";

const ICONS: Record<(typeof NAV_DESTINATIONS)[number]["href"], LucideIcon> = {
  "/admin": House,
  "/admin/holdings": Wallet,
  "/admin/recurring": Repeat,
  "/admin/connections": Landmark,
};

interface Privacy {
  hidden: boolean;
  toggle: () => void;
}

/** "page" on the destination itself; "true" on a page reached from it (Portfolio's views, Categories). */
const currentOf = (href: (typeof NAV_DESTINATIONS)[number]["href"], pathname: string) =>
  isNavActive(href, pathname) ? (isNavActive(href, pathname, { exact: true }) ? "page" : "true") : undefined;

/** The rail's destinations: icon over its name in a tile, the current one lime. */
function RailLinks() {
  const pathname = usePathname();
  return NAV_DESTINATIONS.map(({ href, label }) => {
    const Icon = ICONS[href];
    const active = isNavActive(href, pathname);
    return (
      <Link
        key={href}
        href={href}
        aria-current={currentOf(href, pathname)}
        className={cn(
          "flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md border-2 px-0.5 py-1.5 font-mono text-xs font-bold tracking-tight outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring lg:flex-none",
          active ? "border-border bg-primary text-primary-foreground" : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
        )}
      >
        <Icon aria-hidden className="size-5 shrink-0" />
        {label}
      </Link>
    );
  });
}

/**
 * A bottom-bar item: a 24px icon in a pill over a 12px label; the current one has a lime pill with an ink outline (lime
 * alone is 1.2:1 on the bar in light mode, under the 3:1 a state needs; dark mode's outline is the cards' tone) and a
 * bold label in ink. Every other label, Add's included, is medium and muted, so bold ink means "you are here" alone.
 */
const barItemClass = (active: boolean) =>
  cn(
    "flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
    active ? "font-bold text-foreground" : "font-medium text-muted-foreground"
  );

function BarIcon({ active, icon: Icon }: { active: boolean; icon: LucideIcon }) {
  return (
    <span className={cn("flex h-8 w-14 items-center justify-center rounded-full border-2 border-transparent transition-colors", active && "border-border bg-primary text-primary-foreground")}>
      <Icon aria-hidden className="size-6" />
    </span>
  );
}

function BarLink({ href, label }: (typeof NAV_DESTINATIONS)[number]) {
  const pathname = usePathname();
  const active = isBarActive(href, pathname);
  return (
    <Link href={href} aria-current={active ? (isNavActive(href, pathname, { exact: true }) ? "page" : "true") : undefined} className={barItemClass(active)}>
      <BarIcon active={active} icon={ICONS[href]} />
      {label}
    </Link>
  );
}

/** Wide screens: a rail down the left, so the Overview keeps its full height. */
export function SideNav() {
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-20 flex-col gap-2 border-r-2 border-border bg-background px-1.5 pt-safe lg:flex">
      <Link href="/admin" aria-label="bnetpineda.dev finance, home" className="mt-3 mb-2 self-center rounded-sm bg-primary px-1.5 font-display text-lg text-primary-foreground">
        bp
      </Link>
      <nav aria-label="Main" className="flex flex-col gap-1">
        <RailLinks />
      </nav>
      <div className="mt-auto mb-3 flex flex-col items-center gap-1">
        <ThemeToggle />
        <AccountMenu side="right" align="end" tooltip="Backup and sign-in">
          <Button variant="ghost" size="icon" aria-label="Backup and sign-in">
            <CircleUserRound />
          </Button>
        </AccountMenu>
      </div>
    </aside>
  );
}

/**
 * What used to fill a Settings page, none of it needed often: backup, restore, ending every session,
 * and log out (the rail's menu; phones have the same in More). Its dialogs open once the menu has
 * closed, and have no trigger of their own, so closing one hands focus back to the menu's button.
 */
function AccountMenu({ side, align, tooltip, children }: {
  side?: "right" | "bottom";
  align?: "start" | "end";
  tooltip?: string;
  children: ReactNode;
}) {
  const [pending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<"restore" | "sign-out" | null>(null);
  const next = useRef<typeof dialog>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const returnFocus = (event: Event) => {
    event.preventDefault();
    triggerRef.current?.focus();
  };
  const trigger = (
    <DropdownMenuTrigger asChild ref={triggerRef}>
      {children}
    </DropdownMenuTrigger>
  );
  return (
    <>
      <DropdownMenu>
        {tooltip ? (
          <Tooltip>
            <TooltipTrigger asChild>{trigger}</TooltipTrigger>
            <TooltipContent side={side}>{tooltip}</TooltipContent>
          </Tooltip>
        ) : (
          trigger
        )}
        <DropdownMenuContent
          side={side}
          align={align}
          onCloseAutoFocus={() => {
            if (next.current) setDialog(next.current);
            next.current = null;
          }}
        >
          {SECONDARY_DESTINATIONS.map(({ href, label }) => (
            <DropdownMenuItem key={href} asChild>
              <Link href={href}>
                <Receipt /> {label}
              </Link>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <a href="/admin/export" download>
              <Download /> Export a backup
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => { next.current = "restore"; }}>
            <Upload /> Restore from backup…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => { next.current = "sign-out"; }}>
            <MonitorSmartphone /> Sign out everywhere…
          </DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onSelect={() => startTransition(async () => { await logout(); })}>
            <LogOut /> Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <RestoreBackup open={dialog === "restore"} onOpenChange={(open) => setDialog(open ? "restore" : null)} onCloseAutoFocus={returnFocus} />
      <SignOutEverywhere open={dialog === "sign-out"} onOpenChange={(open) => setDialog(open ? "sign-out" : null)} onCloseAutoFocus={returnFocus} />
    </>
  );
}

/**
 * Phones and tablets: always on screen, in thumb reach. Overview · Portfolio · Add · Recurring · Accounts.
 * The middle fifth is Add's: the trigger itself (`AddEntry`/`AddEntryAnywhere`, `Button size="add"`) is
 * rendered by the page's header, so it is one element at every width, and sits over this slot as the raised
 * centre item; the bar keeps the room free. It sits under the header's layer (z-30), so Add's circle can
 * rise above the bar's top edge. More (pages without a tab, display, backup, sign-in) is in the app bar. Its rule
 * is the cards' outline tone in dark mode (`--border` below lg), so the frame is no louder than the content. A page
 * without a tab lights the tab it belongs to (`isBarActive`): Categories the Overview, Bank activity Accounts, Tax
 * Recurring.
 */
export function BottomNav() {
  const [overview, portfolio, recurring, accounts] = NAV_DESTINATIONS;
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex border-t-2 border-border bg-background px-1 pb-safe lg:hidden">
      <BarLink {...overview} />
      <BarLink {...portfolio} />
      <span aria-hidden className="h-16 min-w-0 flex-1" />
      <BarLink {...recurring} />
      <BarLink {...accounts} />
    </nav>
  );
}

/**
 * A group of More's items; its name is announced on entering it and shown as a small heading. The heading, the rows'
 * icons and the hairline between groups all start at the sheet title's edge (the rows' wash bleeds past it).
 */
function MoreGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="relative flex flex-col pt-2 before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-border/15 first:pt-0 first:before:hidden">
      <div aria-hidden className="px-3 py-1 type-eyebrow text-muted-foreground">
        {title}
      </div>
      {children}
    </div>
  );
}

/** A setting as a whole row: its label, then a switch's look; the row is the control (role="menuitemcheckbox"). */
function MoreSwitch({ icon: Icon, label, checked, onCheckedChange }: { icon: LucideIcon; label: string; checked: boolean; onCheckedChange: (checked: boolean) => void }) {
  return (
    <RowButton size="menu" role="menuitemcheckbox" aria-checked={checked} icon={<Icon />} chevron={false} end={<SwitchIndicator checked={checked} />} onClick={() => onCheckedChange(!checked)}>
      {label}
    </RowButton>
  );
}

/** Up and down arrows (and Home, End) move between More's items, as in any menu; Tab still walks them too. */
function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
  const keys: Record<string, (i: number, n: number) => number> = {
    ArrowDown: (i, n) => (i + 1) % n,
    ArrowUp: (i, n) => (i - 1 + n) % n,
    Home: () => 0,
    End: (_, n) => n - 1,
  };
  const step = keys[event.key];
  if (!step) return;
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])')];
  if (!items.length) return;
  event.preventDefault();
  items[step(items.indexOf(document.activeElement as HTMLElement), items.length)]?.focus();
}

/**
 * More (phones and tablets), the app bar's last icon (⋯): the pages without a tab, display settings (Hide
 * amounts among them, so it is two taps away), backups and sign-in, as a menu of 48px rows in a bottom sheet,
 * in thumb reach. A page opened from here closes it; Restore and Sign out everywhere open their own dialog
 * once the sheet has closed, and give focus back to More.
 */
export function MoreMenu({ privacy }: { privacy: Privacy }) {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [shownFor, setShownFor] = useState(pathname);
  const [pending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<"restore" | "sign-out" | null>(null);
  const next = useRef<typeof dialog>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  if (pathname !== shownFor) {
    setShownFor(pathname);
    if (open) setOpen(false);
  }
  const returnFocus = (event: Event) => {
    event.preventDefault();
    triggerRef.current?.focus();
  };
  const thenOpen = (which: "restore" | "sign-out") => {
    next.current = which;
    setOpen(false);
  };

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button ref={triggerRef} variant="bar" size="bar" aria-label="More…" className="lg:hidden">
            <Ellipsis />
          </Button>
        </SheetTrigger>
        {/* `auto`: the same bottom sheet as every other sheet on a phone (a side sheet on a tablet). */}
        <SheetContent
          side="auto"
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            if (!next.current) return;
            event.preventDefault();
            setDialog(next.current);
            next.current = null;
          }}
        >
          <SheetHeader>
            <SheetTitle>More</SheetTitle>
          </SheetHeader>
          <SheetBody>
            {/* The rows' 12px inset is pulled into the sheet's 16px padding, so their icons start at the title's edge. */}
            <div role="menu" aria-label="More" onKeyDown={moveFocus} className="-mx-3 flex flex-col gap-2">
              <MoreGroup title="Pages">
                {/* Pages are routes: rows with a chevron (RowLink). The rest act in place, so they have none. */}
                <RowLink size="menu" role="menuitem" href="/admin/categories" icon={<Tags />} aria-current={pathname === "/admin/categories" ? "page" : undefined} onClick={() => pathname === "/admin/categories" && setOpen(false)}>
                  Categories and rules
                </RowLink>
                {SECONDARY_DESTINATIONS.map(({ href, label }) => (
                  <RowLink key={href} size="menu" role="menuitem" href={href} icon={<Receipt />} aria-current={pathname === href ? "page" : undefined} onClick={() => pathname === href && setOpen(false)}>
                    {label}
                  </RowLink>
                ))}
              </MoreGroup>
              <MoreGroup title="Display">
                <MoreSwitch icon={EyeOff} label="Hide amounts" checked={privacy.hidden} onCheckedChange={privacy.toggle} />
                <MoreSwitch icon={Moon} label="Dark theme" checked={resolvedTheme === "dark"} onCheckedChange={(dark) => setTheme(dark ? "dark" : "light")} />
              </MoreGroup>
              <MoreGroup title="Data">
                {/* A download, not a page: never prefetched (that would build a backup), and no chevron. */}
                <RowLink size="menu" role="menuitem" href="/admin/export" download prefetch={false} icon={<Download />} chevron={false}>
                  Export a backup
                </RowLink>
                <RowButton size="menu" role="menuitem" icon={<Upload />} chevron={false} onClick={() => thenOpen("restore")}>
                  Restore from backup…
                </RowButton>
              </MoreGroup>
              <MoreGroup title="Account">
                <RowButton size="menu" role="menuitem" icon={<MonitorSmartphone />} chevron={false} onClick={() => thenOpen("sign-out")}>
                  Sign out everywhere…
                </RowButton>
                <RowButton size="menu" role="menuitem" icon={<LogOut />} chevron={false} disabled={pending} onClick={() => startTransition(async () => { await logout(); })}>
                  Log out
                </RowButton>
              </MoreGroup>
            </div>
          </SheetBody>
        </SheetContent>
      </Sheet>
      <RestoreBackup open={dialog === "restore"} onOpenChange={(open) => setDialog(open ? "restore" : null)} onCloseAutoFocus={returnFocus} />
      <SignOutEverywhere open={dialog === "sign-out"} onOpenChange={(open) => setDialog(open ? "sign-out" : null)} onCloseAutoFocus={returnFocus} />
    </>
  );
}

/**
 * The four views of Portfolio. From lg a row of chips; below lg section tabs: one row that never
 * wraps (it scrolls sideways if it must), sharing the width, the current view ink and bold over an ink
 * bar (lime in dark mode). Below lg every view's page header is empty (its actions move under the tabs), so
 * the tabs sit flush under the app bar on all four views and stay pinned there while the view scrolls
 * (decision 9 of .mobile-ux/R4-SPEC.md), on the page's colour, with the view's content 16px under them.
 * `data-slot="section-tabs"` tells the page (globals.css) to keep sticky day headers and jumps below them.
 */
export function PortfolioSections() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Portfolio sections"
      data-slot="section-tabs"
      className="mb-4 flex flex-wrap gap-2 max-lg:sticky max-lg:top-app-bar max-lg:z-20 max-lg:-mx-4 max-lg:-mt-4 max-lg:flex-nowrap max-lg:gap-0 max-lg:overflow-x-auto max-lg:border-b max-lg:border-border/15 max-lg:bg-background max-lg:px-1 max-lg:scrollbar-none"
    >
      {PORTFOLIO_SECTIONS.map(({ href, label }) => (
        <Button key={href} asChild size="sm" variant="tab" className="max-lg:flex-1">
          <Link href={href} aria-current={pathname === href ? "page" : undefined}>
            {label}
          </Link>
        </Button>
      ))}
    </nav>
  );
}
