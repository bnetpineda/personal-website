import { describe, expect, test } from "bun:test"
import { createOverlayHistory, type OverlayHistoryEnv } from "./overlay-history"

/*
 * A browser's session history in miniature: entries with keys, URLs and state; pushState/replaceState apply at
 * once; go() and traverseTo() land later (as in Chrome, the target is fixed when go() is called), firing
 * currententrychange and then popstate. "Next" is a popstate listener registered after the controller's.
 */
class FakeBrowser {
  entries: { key: string; url: string; state: unknown }[]
  index = 0
  now = 0
  private keys = 0
  private timers: { at: number; seq: number; run: () => void }[] = []
  private seq = 0
  private microtasks: (() => void)[] = []
  private popListeners: ((event: { state: unknown; stopImmediatePropagation(): void }) => void)[] = []
  private changeListeners: ((event: { navigationType: string; from: { key: string; url: string; index: number } }) => void)[] = []
  /** Popstates Next saw: the URLs it was asked to re-render. */
  nextSaw: string[] = []

  constructor(url = "https://x.test/admin/recurring", withNavigationApi = true) {
    this.entries = [{ key: `k${this.keys++}`, url, state: { __NA: true } }]
    this.withNavigationApi = withNavigationApi
  }
  withNavigationApi: boolean

  get current() {
    return this.entries[this.index]
  }

  env(): OverlayHistoryEnv {
    const history = Object.defineProperties(
      { pushState: (data: unknown) => this.pushState(data), go: (delta: number) => this.go(delta) },
      { state: { get: () => this.current.state } }
    ) as unknown as OverlayHistoryEnv["history"]
    const location = Object.defineProperties({}, { href: { get: () => this.current.url } }) as unknown as OverlayHistoryEnv["location"]
    const navigation = this.withNavigationApi
      ? (Object.defineProperties(
          {
            traverseTo: (key: string) => this.traverseTo(key),
            addEventListener: (_type: "currententrychange", listener: (event: { navigationType?: string | null; from: { key: string; url: string | null; index: number } }) => void) => {
              this.changeListeners.push(listener as (event: { navigationType: string; from: { key: string; url: string; index: number } }) => void)
            },
          },
          { currentEntry: { get: () => ({ key: this.current.key, url: this.current.url, index: this.index }) } }
        ) as unknown as OverlayHistoryEnv["navigation"])
      : undefined
    return {
      history,
      location,
      navigation,
      addPopStateListener: (listener) => this.popListeners.push(listener),
      setTimeout: (callback, ms) => this.later(ms, callback),
      clearTimeout: (handle) => {
        this.timers = this.timers.filter((t) => t !== handle)
      },
      queueMicrotask: (callback) => this.microtasks.push(callback),
      now: () => this.now,
    }
  }

  /** Next's own listener, registered after the controller's (as in the app: Next adds it after hydration). */
  installNext() {
    this.popListeners.push(() => this.nextSaw.push(this.current.url))
  }

  later(ms: number, run: () => void) {
    const timer = { at: this.now + ms, seq: this.seq++, run }
    this.timers.push(timer)
    return timer
  }

  private drain() {
    while (this.microtasks.length) this.microtasks.shift()!()
  }

  /** Runs microtasks, then timers and traversals due within `ms` (each followed by its microtasks). */
  advance(ms = 2000) {
    const end = this.now + ms
    this.drain()
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at || a.seq - b.seq)
      const next = this.timers[0]
      if (!next || next.at > end) break
      this.timers.shift()
      this.now = next.at
      next.run()
      this.drain()
    }
    this.now = end
  }

  private change(type: string, fromIndex: number) {
    const from = this.entries[fromIndex] ?? this.current
    for (const listener of this.changeListeners) listener({ navigationType: type, from: { key: from.key, url: from.url, index: type === "replace" ? -1 : fromIndex } })
  }

  pushState(data: unknown, url?: string) {
    const from = this.index
    this.entries.splice(this.index + 1)
    this.entries.push({ key: `k${this.keys++}`, url: url ?? this.current.url, state: data })
    this.index++
    this.change("push", from)
  }

  replaceState(data: unknown, url?: string) {
    this.entries[this.index] = { ...this.current, state: data, url: url ?? this.current.url }
    this.change("replace", this.index)
  }

  private land(target: number) {
    if (target < 0 || target >= this.entries.length || target === this.index) return
    const from = this.index
    this.index = target
    this.change("traverse", from)
    let stopped = false
    const event = { state: this.current.state, stopImmediatePropagation: () => { stopped = true } }
    for (const listener of [...this.popListeners]) {
      if (stopped) break
      listener(event)
    }
  }

  go(delta: number) {
    const target = this.index + delta
    this.later(1, () => this.land(target))
  }

  traverseTo(key: string) {
    this.later(1, () => this.land(this.entries.findIndex((e) => e.key === key)))
  }

  /** The person's Back. */
  back() {
    this.go(-1)
    this.advance(5)
  }
}

function setup(options: { navigationApi?: boolean } = {}) {
  const browser = new FakeBrowser(undefined, options.navigationApi ?? true)
  const controller = createOverlayHistory(browser.env())
  browser.installNext()
  return { browser, controller }
}

/** An overlay as a Sheet root would register it. */
function overlay(controller: ReturnType<typeof createOverlayHistory>, options: { veto?: () => boolean } = {}) {
  const state = { open: true, backs: 0, release: () => {} }
  state.release = controller.open({
    back: () => {
      state.backs++
      if (options.veto?.()) return false
      state.open = false
      state.release()
      return true
    },
  })
  return state
}

describe("overlay history", () => {
  test("opening pushes one entry on the same URL; closing steps back over it without Next re-rendering", () => {
    const { browser, controller } = setup()
    const sheet = overlay(controller)
    browser.advance()
    expect(browser.entries.length).toBe(2)
    expect(browser.index).toBe(1)
    expect(browser.current.url).toBe("https://x.test/admin/recurring")

    sheet.release() // ✕ or Escape
    browser.advance()
    expect(browser.index).toBe(0)
    expect(browser.nextSaw).toEqual([])
    expect(controller.inspect().stack).toBeNull()
  })

  test("Back closes the open sheet and stays on the page", () => {
    const { browser, controller } = setup()
    const sheet = overlay(controller)
    browser.advance()
    browser.back()
    browser.advance()
    expect(sheet.open).toBe(false)
    expect(sheet.backs).toBe(1)
    expect(browser.index).toBe(0)
    expect(browser.current.url).toBe("https://x.test/admin/recurring")
    expect(browser.nextSaw).toEqual([])
  })

  test("a prompt over a sheet: Back closes the prompt only; Discard closes both in one step", () => {
    const { browser, controller } = setup()
    const sheet = overlay(controller)
    browser.advance()
    const prompt = overlay(controller)
    browser.advance()
    expect(browser.index).toBe(2)

    browser.back()
    browser.advance()
    expect(prompt.open).toBe(false)
    expect(sheet.open).toBe(true)
    expect(browser.index).toBe(1)

    const again = overlay(controller)
    browser.advance()
    expect(browser.index).toBe(2)
    again.release()
    sheet.release() // Discard
    browser.advance()
    expect(browser.index).toBe(0)
    expect(browser.nextSaw).toEqual([])
  })

  test("a changed form that asks before closing keeps its entry, and its prompt gets one", () => {
    const { browser, controller } = setup()
    let prompt: ReturnType<typeof overlay> | null = null
    const sheet = overlay(controller, {
      veto: () => {
        prompt = overlay(controller)
        return true
      },
    })
    browser.advance()
    browser.back()
    browser.advance()
    expect(sheet.open).toBe(true)
    expect(prompt).not.toBeNull()
    expect(browser.index).toBe(2) // the sheet's entry again, and the prompt's
    expect(browser.entries.length).toBe(3)
  })

  test("a link followed from a sheet: no step back under the navigation; Back from the new page skips the old entry", () => {
    const { browser, controller } = setup()
    const sheet = overlay(controller)
    browser.advance()
    controller.noteNavigation() // the click on the link
    sheet.release() // the sheet closes as the navigation starts
    browser.advance(50)
    expect(browser.index).toBe(1) // nothing undone under the navigation
    browser.pushState({ __NA: true }, "https://x.test/admin/categories") // Next commits the new page
    browser.advance()
    expect(browser.current.url).toBe("https://x.test/admin/categories")

    browser.back()
    browser.advance()
    expect(browser.current.url).toBe("https://x.test/admin/recurring")
    expect(browser.index).toBe(0) // past the sheet's old entry, on the page's own
  })

  test("a sheet that stays open across a navigation gets an entry on the new page", () => {
    const { browser, controller } = setup()
    const sheet = overlay(controller)
    browser.advance()
    browser.pushState({ __NA: true }, "https://x.test/admin/connections")
    browser.advance()
    expect(browser.current.url).toBe("https://x.test/admin/connections")
    expect(browser.index).toBe(3)
    browser.back()
    browser.advance()
    expect(sheet.open).toBe(false)
    expect(browser.current.url).toBe("https://x.test/admin/connections")
  })

  test("a navigation that lands while our step back is on its way is put back", () => {
    const { browser, controller } = setup()
    const sheet = overlay(controller)
    browser.advance()
    sheet.release()
    browser.advance(0) // the step back has been asked for…
    browser.advance(1)
    // …but this time make the race: re-open, then let a navigation commit between go() and its landing.
    const again = overlay(controller)
    browser.advance()
    again.release()
    browser.later(0, () => browser.pushState({ __NA: true }, "https://x.test/admin/holdings"))
    browser.advance()
    expect(browser.current.url).toBe("https://x.test/admin/holdings")
  })

  test("re-opening while a step back is on its way pushes after it lands", () => {
    const { browser, controller } = setup()
    const sheet = overlay(controller)
    browser.advance()
    sheet.release()
    browser.advance(0)
    const again = overlay(controller)
    browser.advance()
    expect(again.open).toBe(true)
    expect(browser.index).toBe(1)
    expect(browser.entries.length).toBe(2)
  })

  test("Back right after closing (entry still waiting on a navigation that never came) leaves the page in one press", () => {
    const { browser, controller } = setup()
    browser.pushState({ __NA: true }, "https://x.test/admin/recurring?x=1")
    browser.advance()
    const sheet = overlay(controller)
    browser.advance()
    controller.noteNavigation()
    sheet.release()
    browser.advance(100)
    browser.back()
    browser.advance(100)
    expect(browser.current.url).toBe("https://x.test/admin/recurring")
    expect(browser.index).toBe(0)
  })

  test("without the Navigation API: entries are marked in history.state", () => {
    const { browser, controller } = setup({ navigationApi: false })
    const sheet = overlay(controller)
    browser.advance()
    expect(browser.index).toBe(1)
    browser.back()
    browser.advance()
    expect(sheet.open).toBe(false)
    expect(browser.index).toBe(0)

    const again = overlay(controller)
    browser.advance()
    again.release()
    browser.advance()
    expect(browser.index).toBe(0)
  })
})
