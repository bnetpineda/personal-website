"use client"

import * as React from "react"

/*
 * Android's back gesture (and the browser's Back button) closes the top sheet or dialog instead of
 * leaving the page, as it does in native apps.
 *
 * Every open overlay holds one history entry on top of the page's own (same URL): opening one pushes an
 * entry, closing it any other way (Escape, ✕, Save, Discard) steps back over it, and Back takes the top
 * entry, which closes the top overlay. Nested overlays (a discard prompt over a sheet) stack up. An
 * overlay that won't close on Back (a changed form asks first) keeps its entry.
 *
 * Next.js keeps its router state in history.state. Entries are pushed without a URL, so Next's patched
 * pushState copies its state into them and doesn't navigate; when Back lands on an entry with the same
 * URL, Next isn't told (this module's popstate listener is registered before Next's and stops the
 * event), so nothing re-renders and a navigation that is on its way isn't cancelled.
 *
 * A link followed from inside an overlay navigates on top of the overlay's entry. That entry isn't
 * stepped back over (it would undo the navigation); it stays behind the new page, and Back steps past
 * it later so one press still means one step.
 */

const KEY = "__overlay"
/** After a link or command starts a navigation, how long a closing overlay leaves its entry alone. */
const NAVIGATION_GRACE_MS = 2500
/** A step back of ours that never lands (no such entry) stops blocking after this. */
const TRAVERSAL_TIMEOUT_MS = 1000
/** An overlay told to close by Back that is still open after this gets its entry back. */
const CLOSING_TIMEOUT_MS = 400
const MAX_SKIPS = 8

export interface OverlayLayer {
  /** Back took this overlay's entry. Return true when it closes, false when it stays open (e.g. it asks first). */
  back: () => boolean
}

interface EntryInfo {
  key: string
  url: string | null
  index: number
}

interface NavigationLike {
  readonly currentEntry: EntryInfo | null
  traverseTo?(key: string): unknown
  addEventListener(type: "currententrychange", listener: (event: { navigationType?: string | null; from: EntryInfo }) => void): void
}

export interface OverlayHistoryEnv {
  history: { readonly state: unknown; pushState(data: unknown, unused: string): void; go(delta: number): void }
  location: { readonly href: string }
  /** The Navigation API, where the browser has it: entry keys survive Next's replaceState. */
  navigation?: NavigationLike
  addPopStateListener(listener: (event: { readonly state: unknown; stopImmediatePropagation(): void }) => void): void
  addClickListener?(listener: (event: MouseEvent) => void): void
  setTimeout(callback: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
  queueMicrotask(callback: () => void): void
  now(): number
}

interface Mark {
  token: string
  depth: number
}

function markOf(state: unknown): Mark | null {
  const mark = state && typeof state === "object" ? (state as Record<string, unknown>)[KEY] : null
  return mark && typeof mark === "object" && typeof (mark as Mark).token === "string" && typeof (mark as Mark).depth === "number" ? (mark as Mark) : null
}

function snapshot(entry: EntryInfo | null | undefined): EntryInfo | null {
  return entry ? { key: entry.key, url: entry.url, index: entry.index } : null
}

type Step =
  | { kind: "pop"; target: number }
  | { kind: "leave" | "skip"; dir: number; skips: number }
  | { kind: "return" }

export function createOverlayHistory(env: OverlayHistoryEnv) {
  type Layer = OverlayLayer & { closingSince: number | null }
  const layers: Layer[] = []
  /** The page's entry the open overlays sit on, and the keys of the entries pushed for them (depth 1, 2, …). */
  let stack: { token: string; baseKey: string | null; baseUrl: string; keys: string[] } | null = null
  /** Which of our entries is current: 0 = the page's own. */
  let depth = 0
  let step: (Step & { fromKey: string | null; timer: unknown }) | null = null
  let syncTimer: unknown = null
  let syncAt = Infinity
  let syncQueued = false
  let navigatingUntil = -Infinity
  let pushing = false
  /** The entry a traversal left (currententrychange fires before popstate). */
  let left: EntryInfo | null = null
  /** Overlay entries left behind a navigation; Back steps past them. */
  const stale = new Set<string>()
  let tokens = 0

  const nav = env.navigation
  const active = () => layers.filter((layer) => layer.closingSince === null)
  const currentKey = () => nav?.currentEntry?.key ?? null

  // Reloaded on an overlay's entry: no overlay is open any more, so it's left over.
  if (markOf(env.history.state) && currentKey()) stale.add(currentKey()!)

  /**
   * Syncs history with the open overlays: at the end of the current task (a microtask), so the overlays that
   * open or close together in one event (a prompt and its sheet) move history once, and a step back after a
   * close is on its way before anything else can start a navigation; or after `delay` ms.
   */
  function schedule(delay = 0) {
    if (delay <= 0) {
      if (syncQueued) return
      syncQueued = true
      env.queueMicrotask(() => {
        syncQueued = false
        sync()
      })
      return
    }
    const at = env.now() + delay
    if (syncTimer !== null && syncAt <= at) return
    if (syncTimer !== null) env.clearTimeout(syncTimer)
    syncAt = at
    syncTimer = env.setTimeout(() => {
      syncTimer = null
      syncAt = Infinity
      sync()
    }, delay)
  }

  /** Where the current entry sits among ours: 0 = the page's own, null = not one of ours. */
  function position(): number | null {
    if (!stack) return null
    const key = currentKey()
    if (key && stack.baseKey) {
      if (key === stack.baseKey) return 0
      const index = stack.keys.indexOf(key)
      return index >= 0 ? index + 1 : null
    }
    const mark = markOf(env.history.state)
    if (mark) return mark.token === stack.token ? mark.depth : null
    return env.location.href === stack.baseUrl ? 0 : null
  }

  function establish() {
    stack = { token: `${Date.now().toString(36)}.${++tokens}.${Math.random().toString(36).slice(2, 8)}`, baseKey: currentKey(), baseUrl: env.location.href, keys: [] }
    depth = 0
  }

  /** Our entries are behind a navigation now: forget them (Back steps past them). */
  function abandon() {
    if (stack) for (const key of stack.keys) if (key) stale.add(key)
    stack = null
    depth = 0
  }

  function pushTo(want: number) {
    const s = stack!
    pushing = true
    try {
      while (depth < want) {
        depth++
        env.history.pushState({ [KEY]: { token: s.token, depth } satisfies Mark }, "")
        const key = currentKey()
        if (key) s.keys[depth - 1] = key
      }
    } finally {
      pushing = false
    }
    s.keys.length = Math.min(s.keys.length, depth)
  }

  function go(next: Step, delta: number) {
    step = { ...next, fromKey: currentKey(), timer: env.setTimeout(() => { step = null; schedule() }, TRAVERSAL_TIMEOUT_MS) }
    env.history.go(delta)
  }

  function sync() {
    if (step) return
    const want = active().length
    if (!stack) {
      if (!want) return
      establish()
    }
    const at = position()
    if (at === null) {
      // Not on one of our entries: something navigated. Start again on this entry.
      abandon()
      if (want) {
        establish()
        pushTo(want)
      }
      return
    }
    depth = at
    if (want > depth) return pushTo(want)
    if (want < depth) {
      const wait = navigatingUntil - env.now()
      if (wait > 0) {
        // A link or command is navigating: its entry goes on top of ours rather than racing a step back.
        // Without the Navigation API Next would see that step, so the entry stays and Back skips it.
        if (nav) schedule(wait + 50)
        return
      }
      return go({ kind: "pop", target: want }, want - depth)
    }
    if (!want && depth === 0) stack = null
  }

  function isStale() {
    const key = currentKey()
    return (key !== null && stale.has(key)) || (markOf(env.history.state) !== null && position() === null)
  }

  function direction(from: EntryInfo | null) {
    const here = nav?.currentEntry
    if (from && here && from.index >= 0 && here.index >= 0 && from.index !== here.index) return Math.sign(here.index - from.index)
    return -1
  }

  function reviveClosing() {
    let changed = false
    for (const layer of layers) {
      if (layer.closingSince !== null && env.now() - layer.closingSince >= CLOSING_TIMEOUT_MS - 5) {
        layer.closingSince = null
        changed = true
      }
    }
    if (changed) schedule()
  }

  /** Back took the entries above `at`: close those overlays, the top one first. */
  function closeAbove(at: number) {
    for (const layer of active().slice(at).reverse()) if (layer.back()) layer.closingSince = env.now()
    schedule()
    env.setTimeout(reviveClosing, CLOSING_TIMEOUT_MS)
  }

  function onPopState(event: { readonly state: unknown; stopImmediatePropagation(): void }) {
    const from = left
    left = null
    const here = nav?.currentEntry ?? null
    const sameUrl = Boolean(from && here && from.url === here.url)
    // Next needn't re-render the page it's already showing (and mustn't cancel a navigation on its way).
    const keep = () => {
      if (sameUrl) event.stopImmediatePropagation()
    }
    const mine = step
    if (mine) {
      env.clearTimeout(mine.timer)
      step = null
    }

    if (mine && from && mine.fromKey && from.key !== mine.fromKey && nav?.traverseTo) {
      // A navigation pushed its page while our step back was on its way, and the step took it back off:
      // return to that page (Next follows both moves).
      abandon()
      step = { kind: "return", fromKey: currentKey(), timer: env.setTimeout(() => { step = null; schedule() }, TRAVERSAL_TIMEOUT_MS) }
      nav.traverseTo(from.key)
      return
    }
    if (mine?.kind === "pop" || mine?.kind === "return") {
      const at = position()
      if (at !== null) {
        depth = at
        if (mine.kind === "pop") keep()
      } else abandon()
      schedule()
      return
    }
    if (mine?.kind === "skip" || mine?.kind === "leave") {
      if (isStale() && mine.skips < MAX_SKIPS) {
        keep()
        go({ kind: "skip", dir: mine.dir, skips: mine.skips + 1 }, mine.dir)
        return
      }
      if (mine.kind === "skip") keep()
      const at = position()
      if (at === null) abandon()
      else depth = at
      schedule()
      return
    }

    // The person pressed Back (or Forward).
    const dir = direction(from)
    const at = position()
    if (at !== null) {
      keep()
      const before = depth
      depth = at
      const open = active().length
      if (at < open) closeAbove(at)
      else if (dir < 0 && before > open) {
        // Back from an entry no overlay needs any more (left while a navigation was expected): do the step
        // that was meant, closing the top overlay or leaving the page.
        if (open) closeAbove(open - 1)
        else go({ kind: "leave", dir: -1, skips: 0 }, -(at + 1))
      } else schedule()
      return
    }
    if (isStale()) {
      // An overlay's entry left behind when a link navigated from it: step past it.
      if (sameUrl) keep()
      go({ kind: "skip", dir, skips: 1 }, dir)
      return
    }
    if (from && stale.has(from.key) && sameUrl) {
      // Back from a left-over entry onto the same page would change nothing: keep going.
      keep()
      go({ kind: "leave", dir, skips: 0 }, dir)
      return
    }
    if (stack || layers.length) {
      // Left this page's entries altogether (a jump of several): its overlays go with them.
      abandon()
      closeAbove(0)
    }
  }

  env.addPopStateListener(onPopState)
  nav?.addEventListener("currententrychange", (event) => {
    if (event.navigationType === "traverse") left = snapshot(event.from)
    else if (event.navigationType === "push" && !pushing && stack) {
      // A navigation pushed its page on top of our entries; they stay behind it. An overlay still open a
      // moment later (one in the layout, not closed by the new page) gets an entry on the new page.
      abandon()
      schedule(300)
    }
  })

  function noteNavigation() {
    navigatingUntil = env.now() + NAVIGATION_GRACE_MS
  }

  env.addClickListener?.((event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const target = event.target as Element | null
    const link = target?.closest?.("a[href]") as HTMLAnchorElement | null
    if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return
    try {
      const url = new URL(link.href, env.location.href)
      const here = new URL(env.location.href)
      if (url.origin === here.origin && (url.pathname !== here.pathname || url.search !== here.search)) noteNavigation()
    } catch {}
  })

  return {
    /** Registers an open overlay; the returned function unregisters it when it closes. */
    open(layer: OverlayLayer) {
      const entry: Layer = { back: () => layer.back(), closingSince: null }
      layers.push(entry)
      schedule()
      return () => {
        const index = layers.indexOf(entry)
        if (index >= 0) layers.splice(index, 1)
        schedule()
      }
    },
    noteNavigation,
    /** For tests: what the controller believes. */
    inspect: () => ({ layers: layers.length, open: active().length, depth, stack: stack ? { keys: [...stack.keys] } : null, stepping: step?.kind ?? null }),
  }
}

type OverlayHistory = ReturnType<typeof createOverlayHistory>

function browserEnv(): OverlayHistoryEnv {
  return {
    history: window.history,
    location: window.location,
    navigation: (window as unknown as { navigation?: NavigationLike }).navigation,
    addPopStateListener: (listener) => window.addEventListener("popstate", listener),
    addClickListener: (listener) => document.addEventListener("click", listener, true),
    setTimeout: (callback, ms) => window.setTimeout(callback, ms),
    clearTimeout: (handle) => window.clearTimeout(handle as number),
    queueMicrotask: (callback) => window.queueMicrotask(callback),
    now: () => performance.now(),
  }
}

let controller: OverlayHistory | null = null

function overlayHistory(): OverlayHistory | null {
  if (typeof window === "undefined") return null
  // One per page, also across hot reloads of this module.
  const global = window as unknown as { __overlayHistory?: OverlayHistory }
  controller ??= global.__overlayHistory ??= createOverlayHistory(browserEnv())
  return controller
}

// Installed as soon as the module loads, so the popstate listener comes before Next's (an effect after hydration).
overlayHistory()

/** A command (⌘K) is about to navigate: the overlay closing with it leaves its entry for the new page to cover. */
export function noteNavigation() {
  overlayHistory()?.noteNavigation()
}

/**
 * While `open`, the overlay holds a history entry, and Back calls `onBack` instead of leaving the page.
 * `onBack` returns whether the overlay closes (false keeps it open with its entry, e.g. to ask first).
 */
export function useOverlayHistory(open: boolean, onBack: () => boolean) {
  const back = React.useEffectEvent(onBack)
  React.useEffect(() => {
    if (!open) return
    return overlayHistory()?.open({ back: () => back() })
  }, [open])
}

type EscapeHandler = (event: KeyboardEvent) => void

/** What an overlay's root shares with its content: where the content's Escape handler goes, and a way to close. */
interface OverlayRoot {
  /** The content's onEscapeKeyDown, which Back and gestures run like Escape. */
  setEscape: (handler: EscapeHandler | undefined) => void
  /** Closes the overlay the way Escape and Back do (content that stops Escape keeps it open); true when it closes. */
  dismiss: () => boolean
}

export const OverlayRootContext = React.createContext<OverlayRoot | null>(null)

/**
 * The open state for a Radix Dialog/AlertDialog root (controlled or not), wired to history: Back acts like
 * Escape, so content that stops Escape (a changed form asking before it discards) stays open on Back too.
 * Provide `context` through OverlayRootContext around the root.
 */
export function useOverlayRoot({ open: openProp, defaultOpen = false, onOpenChange }: { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void }) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen)
  const open = openProp ?? uncontrolledOpen
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (openProp === undefined) setUncontrolledOpen(next)
      onOpenChange?.(next)
    },
    [openProp, onOpenChange]
  )
  const escapeRef = React.useRef<EscapeHandler | undefined>(undefined)
  const dismiss = React.useCallback(() => {
    const event = new KeyboardEvent("keydown", { key: "Escape", cancelable: true })
    escapeRef.current?.(event)
    if (event.defaultPrevented) return false
    setOpen(false)
    return true
  }, [setOpen])
  useOverlayHistory(open, dismiss)
  const context = React.useMemo<OverlayRoot>(
    () => ({
      setEscape: (handler) => {
        escapeRef.current = handler
      },
      dismiss,
    }),
    [dismiss]
  )
  return { open, setOpen, context }
}

/**
 * Content side of useOverlayRoot: hands the content's onEscapeKeyDown to its root (for Back), and returns the
 * root's dismiss (for gestures that close like Escape).
 */
export function useOverlayEscape(onEscapeKeyDown: EscapeHandler | undefined) {
  const root = React.useContext(OverlayRootContext)
  React.useLayoutEffect(() => {
    if (!root) return
    root.setEscape(onEscapeKeyDown)
    return () => root.setEscape(undefined)
  })
  return root?.dismiss
}
