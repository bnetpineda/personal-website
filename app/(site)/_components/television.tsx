"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, Copy, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SITE } from "@/lib/constants";
import { AboutChannel } from "./about-channel";
import { ClayName } from "./clay-name";
import { ModelKitchen } from "./model-kitchen";
import { play } from "./sound";
import { swipeDirection } from "./tv/swipe";
import type { mountTelevision } from "./tv/motion";
import type { UsageSummary } from "./usage";

// One keycap per channel, in the order of the presets in tv/geometry.ts.
const channels = [
  { id: "home", label: "Home" },
  { id: "work", label: "LightPhrase" },
  { id: "about", label: "About" },
  { id: "contact", label: "Contact" },
] as const;
type Channel = (typeof channels)[number]["id"];
const allLamps = (1 << channels.length) - 1;

function UsageDisplay({ usage, onFlip, reduced, soundButton }: {
  usage: UsageSummary;
  onFlip: () => void;
  reduced: boolean;
  soundButton: React.ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const { period, tokens, exactTokens, cost } = usage[index];
  const previous = (index + usage.length - 1) % usage.length;
  const next = (index + 1) % usage.length;
  return (
    <section className="tv-usage" aria-label="AI usage">
      <div className="tv-period">
        <Button
          type="button" variant="screen" size="icon-lg"
          aria-label={`Show usage for ${usage[previous].period.toLowerCase()}`}
          onClick={() => setIndex(previous)}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <h3>{period}</h3>
        <Button
          type="button" variant="screen" size="icon-lg"
          aria-label={`Show usage for ${usage[next].period.toLowerCase()}`}
          onClick={() => setIndex(next)}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      <dl className="tv-figures" aria-live="polite" aria-atomic="true">
        <div>
          <dt><span className="sr-only">{period} </span>AI tokens<span className="sr-only"> processed</span></dt>
          <dd title={`${exactTokens} tokens processed`}>
            <span aria-hidden="true">{tokens}</span>
            <span className="sr-only">{exactTokens}</span>
          </dd>
        </div>
        <div>
          <dt>Est. API cost</dt>
          <dd data-long={cost.length > 10} title="Estimated at API rates in USD. Actual charges may differ.">{cost}</dd>
        </div>
      </dl>
      {usage[index].models.length > 0 && (
        <ModelKitchen usage={usage[index]} onFlip={onFlip} reduced={reduced} soundButton={soundButton} />
      )}
    </section>
  );
}

function ContactEmail({ email }: { email: string }) {
  const [status, setStatus] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const address = useRef<HTMLAnchorElement>(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(email);
      setStatus("Copied!");
    } catch {
      const selection = window.getSelection();
      if (selection && address.current) {
        selection.selectAllChildren(address.current);
        setStatus("Email selected");
      } else {
        setStatus("Select email to copy");
      }
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus(""), 2000);
  }
  return (
    <>
      <a className="tv-address" ref={address} href={`mailto:${email}`}>{email}</a>
      <Button type="button" variant="screen" size="screen" onClick={copy}>
        {status === "Copied!" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        <span aria-live="polite">{status || "Copy email"}</span>
      </Button>
    </>
  );
}

function Cabinet({ lamps, children }: { lamps: number; children: React.ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const face = useRef<HTMLDivElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const current = useRef(lamps);
  const model = useRef<ReturnType<typeof mountTelevision>>(undefined);

  useEffect(() => {
    current.current = lamps;
    model.current?.tune(lamps);
  }, [lamps]);

  useEffect(() => {
    let disposed = false;
    import("./tv/motion").then(({ mountTelevision }) => {
      if (disposed || !stage.current || !canvas.current || !face.current || !shadow.current) return;
      model.current = mountTelevision(stage.current, canvas.current, face.current, shadow.current, current.current);
    }).catch(() => {
      // The still cabinet keeps the complete interface available without WebGL.
    });
    return () => {
      disposed = true;
      model.current?.dispose();
    };
  }, []);

  return (
    <div ref={stage} className="tv-stage">
      <div aria-hidden="true" ref={shadow} className="tv-shadow" />
      <canvas aria-hidden="true" ref={canvas} className="tv-case" />
      <div ref={face} className="tv-face">
        {children}
        <span className="tv-badge" aria-hidden="true">Pineda</span>
      </div>
    </div>
  );
}

type Boot = "intro" | "replay";

function Startup({ mode, onLight, onDone }: {
  mode: Boot;
  onLight: (lamps: number) => void;
  onDone: () => void;
}) {
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // On slower connections the CSS sequence can finish before hydration.
    // Its finished promise still resolves if the end event already fired.
    const sequence = overlay.current?.getAnimations?.()[0];
    let active = true;
    // Browsers with animations disabled should go straight to the channel.
    Promise.resolve(sequence?.finished).then(() => { if (active) onDone(); }, () => {});
    return () => { active = false; };
  }, [onDone]);

  return (
    <div
      ref={overlay}
      className="tv-startup"
      data-boot={mode}
      aria-hidden="true"
    >
      <div className="tv-loader">
        <span />
        <strong />
        {[1, 3, allLamps].map((lit) => (
          <div key={lit} className="tv-meter" onAnimationEnd={(event) => {
            if (event.animationName === "tv-fill") onLight(lit);
          }} />
        ))}
      </div>
      <div className="tv-boost">
        <svg viewBox="0 0 11 7" fill="currentColor">
          <path d="M0 0h4v1H0zm4 1h1v2H4zM2 3h2v1H2zm2 1h1v2H4zM0 6h4v1H0z" />
          <path d="M6 2h1v1H6zm4 0h1v1h-1zM7 3h1v1H7zm2 0h1v1H9zM8 4h1v1H8zM7 5h1v1H7zm2 0h1v1H9zM6 6h1v1H6zm4 0h1v1h-1z" />
        </svg>
      </div>
    </div>
  );
}

interface TelevisionProps {
  name: string;
  role: string;
  email: string;
  projectUrl: string;
  /** Where the About key leads when scripts are off and the photos can't play. */
  profileUrl: string;
  usage: UsageSummary | null;
}

export function Television({ name, role, email, projectUrl, profileUrl, usage }: TelevisionProps) {
  const links: Record<Channel, string> = { home: "/", work: projectUrl, about: profileUrl, contact: `mailto:${email}` };
  const [channel, setChannel] = useState<Channel>("home");
  const [on, setOn] = useState(true);
  const [boot, setBoot] = useState<Boot | null>("intro");
  const endBoot = useCallback(() => setBoot(null), []);
  const [replays, setReplays] = useState(0);
  const [progress, setProgress] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const flip = useCallback(() => {
    if (audio.current) play(audio.current, "flip");
  }, []);
  const picture = useRef<HTMLDivElement>(null);
  const swipe = useRef<{
    id: number; x: number; y: number; width: number; preview?: Animation;
  } | null>(null);
  const index = channels.findIndex(({ id }) => id === channel);
  const lamps = !on ? 0 : boot ? progress : 1 << index;
  const canReplay = on && channel === "home" && !reduced;
  const logoAction = canReplay ? "Replay intro" : "Home";

  function cue(tone: Parameters<typeof play>[1]) {
    if (!audio.current) return;
    play(audio.current, tone);
  }
  function toggleSound() {
    if (!sound) {
      audio.current ??= new AudioContext();
      cue("on");
    } else {
      void audio.current?.close();
      audio.current = null;
    }
    setSound(!sound);
  }
  function tune(id: Channel) {
    setBoot(null);
    if (on && id === channel) return;
    setOn(true);
    setChannel(id);
    cue(id);
    const hash = id === "home" ? "" : "#" + id;
    if (location.hash !== hash) history.pushState(null, "", location.pathname + location.search + hash);
  }
  function startSwipe(event: PointerEvent<HTMLDivElement>) {
    if (!on || !event.isPrimary || event.button !== 0 || swipe.current) return;
    // Events from the recipe book portal also bubble through React.
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (event.target instanceof Element && event.target.closest("a,button")) return;
    const width = event.currentTarget.clientWidth;
    event.currentTarget.setPointerCapture(event.pointerId);
    swipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY, width };
  }
  function moveSwipe(event: PointerEvent<HTMLDivElement>) {
    const drag = swipe.current;
    if (!drag || drag.id !== event.pointerId || reduced || !picture.current) return;
    const dx = event.clientX - drag.x;
    if (!drag.preview) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(event.clientY - drag.y)) return;
      // Scrub a paused animation without reading layout on every move.
      drag.preview = picture.current.animate(
        [{ transform: "translateX(-5%)" }, { transform: "translateX(5%)" }],
        { duration: 200, fill: "both" },
      );
      drag.preview.pause();
    }
    drag.preview.currentTime = Math.max(0, Math.min(200, 100 + dx * 400 / drag.width));
  }
  function endSwipe(event: PointerEvent<HTMLDivElement>) {
    const drag = swipe.current;
    if (!drag || drag.id !== event.pointerId) return;
    swipe.current = null;
    drag.preview?.cancel();
    if (event.type !== "pointerup" || !on) return;
    const step = swipeDirection(event.clientX - drag.x, event.clientY - drag.y, drag.width);
    if (step) tune(channels[(index + step + channels.length) % channels.length].id);
  }
  function replay() {
    setOn(true);
    setProgress(0);
    if (!reduced) {
      setReplays((count) => count + 1);
      setBoot("replay");
    }
    cue("on");
  }
  function power() {
    if (!on) return replay();
    cue("off");
    setOn(false);
    setBoot(null);
  }
  useEffect(() => {
    function restore() {
      const id = channels.find((item) => "#" + item.id === location.hash)?.id;
      if (location.hash && !id) return;
      setBoot(null);
      setChannel(id || "home");
      setOn(true);
    }
    if (location.hash) restore();
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    function syncMotion() {
      setReduced(preference.matches);
      if (preference.matches) setBoot(null);
    }
    syncMotion();
    window.addEventListener("hashchange", restore);
    preference.addEventListener("change", syncMotion);
    return () => {
      window.removeEventListener("hashchange", restore);
      preference.removeEventListener("change", syncMotion);
      void audio.current?.close();
    };
  }, []);

  const soundButton = (
    <Button type="button" variant="studio" size="studio" onClick={toggleSound} aria-pressed={sound} aria-label="Sound">
      {sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
      {sound ? "Sound on" : "Sound off"}
    </Button>
  );
  return (
    <>
      <header className="portfolio-header">
        <Button
          type="button" variant="studio" size="studio" aria-label={logoAction} title={logoAction}
          disabled={on && channel === "home" && reduced}
          onClick={canReplay ? replay : () => tune("home")}
        >
          <span className="tv-logo" aria-hidden="true">
            <Image src={SITE.icon} alt="" width={48} height={48} unoptimized draggable={false} />
            <Image src="/tv/sunny-wink.webp" alt="" width={48} height={48} unoptimized draggable={false} />
          </span>
        </Button>
        {soundButton}
      </header>
      <main id="main-content" className="portfolio-main">
        <ClayName key={replays} name={name} reduced={reduced} />
        <Tabs value={channel} onValueChange={(id) => tune(id as Channel)} className="items-center">
          <Cabinet lamps={lamps}>
            <TabsList aria-label="TV channels" variant="channels">
              {channels.map(({ id, label }, i) => (
                <TabsTrigger
                  key={id} value={id} data-lit={Boolean(lamps & (1 << i))}
                  onClick={() => { if (!on || boot) tune(id); }}
                >
                  <span>{label}</span>
                </TabsTrigger>
              ))}
            </TabsList>
            <noscript>
              <nav className="tv-channels" aria-label="TV links">
                {channels.map(({ id, label }) => (
                  <a key={id} className="tv-channel" data-lit={id === "home"} href={links[id]}>
                    <span>{label}</span>
                  </a>
                ))}
              </nav>
            </noscript>
            <div
              className="tv-glass" data-on={on}
              onPointerDown={startSwipe} onPointerMove={moveSwipe}
              onPointerUp={endSwipe} onPointerCancel={endSwipe} onLostPointerCapture={endSwipe}
            >
              <div ref={picture} className="tv-picture" inert={!on} onFocus={endBoot}>
                <div className="tv-stars" aria-hidden="true" />
                <TabsContent value="home" forceMount hidden={channel !== "home"}>
                  <div className="tv-program" data-usage={Boolean(usage)}>
                    <div className="tv-intro">
                      <picture className="tv-avatar">
                        <source media="(prefers-reduced-motion: no-preference)" srcSet="/tv/sunny-wave.webp" />
                        <Image
                          src="/tv/sunny.webp" alt="A clay duck wearing headphones at a laptop"
                          width={384} height={336} loading="eager" unoptimized draggable={false}
                        />
                      </picture>
                      <div>
                        <h2 className="tv-greeting">Hello, world!<span className="tv-cursor" aria-hidden="true" /></h2>
                        <p className="tv-role"><span>Ahhh yess,</span> a {role}</p>
                      </div>
                    </div>
                    {usage && <UsageDisplay usage={usage} onFlip={flip} reduced={reduced} soundButton={soundButton} />}
                  </div>
                </TabsContent>
                <TabsContent value="work" forceMount hidden={channel !== "work"}>
                  <div className="tv-program">
                    <div className="tv-symbol">
                      <Image src="/tv/lightphrase.svg" alt="" width={120} height={96} draggable={false} />
                    </div>
                    <h2 className="tv-title">LightPhrase</h2>
                    <p className="tv-description">Rewrite or translate selected text<br />without leaving your app.</p>
                    <Button variant="screen" size="screen" asChild>
                      <a href={projectUrl} target="_blank" rel="noopener noreferrer">
                        Visit LightPhrase <ArrowUpRight aria-hidden="true" />
                      </a>
                    </Button>
                  </div>
                </TabsContent>
                <TabsContent value="about" forceMount hidden={channel !== "about"}>
                  <div className="tv-program">
                    <AboutChannel active={on && !boot && channel === "about"} reduced={reduced} onFlip={flip} />
                  </div>
                </TabsContent>
                <TabsContent value="contact" forceMount hidden={channel !== "contact"}>
                  <div className="tv-program">
                    <div className="tv-symbol">
                      <Image src="/tv/mail.svg" alt="" width={120} height={96} draggable={false} />
                    </div>
                    <h2 className="tv-title">Let’s talk</h2>
                    <ContactEmail email={email} />
                  </div>
                </TabsContent>
              </div>
              {on && !boot && <span key={channel} aria-hidden="true" className="tv-sweep" />}
              {boot && <Startup key={replays} mode={boot} onLight={setProgress} onDone={endBoot} />}
            </div>
            <Button
              type="button"
              variant="power"
              size="power"
              aria-label={on ? "Turn TV off" : "Turn TV on"}
              title={on ? "Turn TV off" : "Turn TV on"}
              onClick={power}
            />
          </Cabinet>
        </Tabs>
      </main>
    </>
  );
}
