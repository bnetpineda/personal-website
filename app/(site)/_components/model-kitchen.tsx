"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ArrowLeft, ChefHat, ChevronLeft, ChevronRight, List, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { USAGE_PROVIDER_ICONS } from "@/components/ui/brand-icons";
import { USAGE_PROVIDER_META } from "@/lib/usage/types";
import type { ModelUsage, UsageSummary } from "./usage";
import { ClayChef } from "./clay-chef";
import { ClayTitle } from "./clay-title";
import { swipeDirection } from "./tv/swipe";

interface KitchenProps {
  usage: UsageSummary[number];
  onFlip: () => void;
  reduced: boolean;
  soundButton: ReactNode;
}

const pageNumber = (number: number) => String(number).padStart(2, "0");

function Recipe({ item, period, page }: { item: ModelUsage; period: string; page: string }) {
  const Icon = USAGE_PROVIDER_ICONS[item.provider];
  return (
    <div className="recipe-slide" data-provider={item.provider}>
      <div className="recipe-caption">
        <span><Icon aria-hidden="true" /> {USAGE_PROVIDER_META[item.provider].label}</span>
        <span>{period} <span>{page}</span></span>
      </div>
      <ClayTitle item={item} />
      <dl className="recipe-stats">
        <div>
          <dt>AI tokens</dt>
          <dd title={item.exactTokens}>
            <span aria-hidden="true">{item.tokens}</span>
            <span className="sr-only">{item.exactTokens}</span>
          </dd>
        </div>
        <div>
          <dt>Est. API cost</dt>
          <dd data-long={item.cost.length > 10} title="Estimated at API rates in USD. Actual charges may differ.">{item.cost}</dd>
        </div>
      </dl>
    </div>
  );
}

function ModelIndex({ models, index, show }: {
  models: ModelUsage[];
  index: number;
  show: (position: number) => void;
}) {
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selected.current?.focus({ preventScroll: true });
    selected.current?.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <div className="recipe-index">
      <div aria-hidden="true">
        {[0, 1].map((column) => (
          <div key={column}><span>Model</span><span>Tokens</span><span>Est. cost</span></div>
        ))}
      </div>
      <ol aria-label="All AI models">
        {models.map((row, position) => {
          const Icon = USAGE_PROVIDER_ICONS[row.provider];
          const active = position === index;
          return (
            <li key={row.provider + ":" + row.model}>
              <Button
                type="button" variant="model" size="studio" title={row.model} data-provider={row.provider}
                ref={active ? selected : null} aria-current={active || undefined}
                onClick={() => show(position)}
              >
                <span>
                  <Icon aria-hidden="true" />
                  <span>{row.name}<small>{USAGE_PROVIDER_META[row.provider].label}</small></span>
                </span>
                <span title={row.exactTokens}>
                  <span aria-hidden="true">{row.tokens}</span>
                  <span className="sr-only">{row.exactTokens} tokens</span>
                </span>
                <span><span className="sr-only">Estimated cost </span>{row.cost}</span>
              </Button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Cookbook({ usage, onFlip, reduced, soundButton }: KitchenProps) {
  const { models, period } = usage;
  const [position, setPosition] = useState(0);
  const [list, setList] = useState(false);
  const [playing, setPlaying] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const count = models.length;
  const index = position % count;
  const item = models[index];

  const advance = useCallback(() => {
    setPosition((current) => (current + 1) % count);
    onFlip();
  }, [count, onFlip]);

  useEffect(() => {
    if (!playing) return;
    const stop = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener("visibilitychange", stop);
    const clock = window.setInterval(advance, 4800);
    return () => {
      window.clearInterval(clock);
      document.removeEventListener("visibilitychange", stop);
    };
  }, [playing, advance]);

  const show = useCallback((next: number) => {
    setPlaying(false);
    setPosition((next + count) % count);
    if (list) {
      setList(false);
      toggle.current?.focus({ preventScroll: true });
    }
    onFlip();
  }, [count, list, onFlip]);

  useEffect(() => {
    // Radix can put focus on the dialog itself if a focused control disappears.
    const dialog = toggle.current?.closest<HTMLElement>('[role="dialog"]');
    if (list || count < 2 || !dialog) return;
    function keys(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
      switch (event.key) {
        case "ArrowLeft": show(index - 1); break;
        case "ArrowRight": show(index + 1); break;
        case "Home": show(0); break;
        case "End": show(count - 1); break;
        default: return;
      }
      event.preventDefault();
    }
    dialog.addEventListener("keydown", keys);
    return () => dialog.removeEventListener("keydown", keys);
  }, [count, index, list, show]);

  function grab(event: PointerEvent<HTMLElement>) {
    if (list || count < 2 || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function release(event: PointerEvent<HTMLElement>) {
    const down = start.current;
    if (!down || down.id !== event.pointerId) return;
    start.current = null;
    const step = swipeDirection(event.clientX - down.x, event.clientY - down.y, event.currentTarget.clientWidth);
    if (step) show(index + step);
  }

  return (
    <div className="kitchen">
      <div className="sr-only">
        <DialogTitle>AI models</DialogTitle>
        <DialogDescription>
          {period}. {count} {count === 1 ? "model" : "models"} with token counts and estimated costs in US dollars.
          {count > 1 && " Use the left and right arrows to change models, or open the model list."}
        </DialogDescription>
      </div>
      <header className="kitchen-header">
        <DialogClose asChild>
          <Button variant="studio" size="studio"><ArrowLeft aria-hidden="true" /> Back to TV</Button>
        </DialogClose>
        {soundButton}
      </header>

      <div className="kitchen-scene" data-list={list} data-wide={list && count > 7}>
        <div className="kitchen-counter" aria-hidden="true" />
        {!list && <ClayChef slide={index} reduced={reduced} onFlip={onFlip} />}
        <div className="recipe-book">
          <div className="recipe-page" onPointerDown={grab} onPointerUp={release}
            onLostPointerCapture={() => { start.current = null; }}>
            {list ? (
              <>
                <div className="recipe-caption"><span>{count} AI models</span><span>{period}</span></div>
                <ModelIndex models={models} index={index} show={show} />
              </>
            ) : (
              <div aria-live={playing ? "off" : "polite"} aria-atomic="true">
                <Recipe key={index} item={item} period={period}
                  page={pageNumber(index + 1) + " / " + pageNumber(count)} />
              </div>
            )}
          </div>
          {count > 1 && (
            <div className="recipe-controls" role="group" aria-label="Model controls">
              <Button
                ref={toggle} variant="cookbook" size="studio" aria-expanded={list}
                onClick={() => { setPlaying(false); setList(!list); onFlip(); }}
              >
                {list ? <ArrowLeft aria-hidden="true" /> : <List aria-hidden="true" />}
                {list ? "Back to recipe" : "All " + count + " models"}
              </Button>
              {!list && (
                <div>
                  <Button variant="cookbook" size="icon-lg" aria-label="Previous model" onClick={() => show(index - 1)}>
                    <ChevronLeft aria-hidden="true" />
                  </Button>
                  <Button variant="cookbook" size="icon-lg" aria-label={playing ? "Pause slideshow" : "Play slideshow"}
                    data-transport="" onClick={() => {
                      if (!playing) advance();
                      setPlaying(!playing);
                    }}>
                    {playing ? <Pause fill="currentColor" aria-hidden="true" /> : <Play fill="currentColor" aria-hidden="true" />}
                  </Button>
                  <Button variant="cookbook" size="icon-lg" aria-label="Next model" onClick={() => show(index + 1)}>
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ModelKitchen(props: KitchenProps) {
  // Portal outside the rotating cabinet, inside the public theme and its fonts.
  const [host, setHost] = useState<HTMLElement | null>(null);
  const count = props.usage.models.length;
  return (
    <Dialog onOpenChange={(open) => {
      if (open) {
        setHost(document.querySelector<HTMLElement>("[data-portfolio]"));
        props.onFlip();
      }
    }}>
      <DialogTrigger asChild>
        <Button type="button" variant="recipes" size="studio">
          <ChefHat aria-hidden="true" />
          {count} AI {count === 1 ? "model" : "models"} <ChevronRight aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent container={host} variant="kitchen" showCloseButton={false}>
        <Cookbook {...props} />
      </DialogContent>
    </Dialog>
  );
}
