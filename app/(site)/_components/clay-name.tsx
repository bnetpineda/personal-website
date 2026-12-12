"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

// Each row in the Blender strip is one pose. Cut in the gaps between the
// letters so that every glyph can move on its own, including the dot on i.
const cuts = [0, 137, 230, 300, 392, 538, 632, 725, 820, 912, 988, 1064, 1206, 1250, 1344, 1437, 1531, 1634];
const width = cuts[cuts.length - 1];
const height = 210;
const frameMs = 65;

export function ClayName({ name, reduced }: { name: string; reduced: boolean }) {
  const surface = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = surface.current;
    if (!canvas || reduced || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const strip = new window.Image();
    const starts: number[] = [];
    const drawn: number[] = [];
    let request = 0;
    let last = -1;
    let frames = 0;

    const draw = (now: number) => {
      let active = false;
      for (let i = 0; i < starts.length; i++) {
        const frame = Math.floor((now - starts[i]) / frameMs);
        if (frame < frames) active = true;
        const pose = frame > 0 && frame < frames ? frame : 0;
        if (pose === drawn[i]) continue;
        drawn[i] = pose;
        const x = cuts[i];
        const w = cuts[i + 1] - x;
        context.clearRect(x, 0, w, height);
        context.drawImage(strip, x, pose * height, w, height, x, 0, w, height);
      }
      request = active ? requestAnimationFrame(draw) : 0;
    };

    const bounce = (event: PointerEvent) => {
      const x = event.offsetX * width / canvas.clientWidth;
      const index = cuts.findIndex((cut) => cut > x) - 1;
      if (index < 0 || index === last) return;
      last = index;
      const now = performance.now();
      if (now - starts[index] < frames * frameMs) return;
      starts[index] = now - frameMs;
      if (!request) request = requestAnimationFrame(draw);
    };
    function leave() { last = -1; }

    strip.onload = () => {
      frames = strip.naturalHeight / height;
      if (strip.naturalWidth !== width || !Number.isInteger(frames)) return;
      const start = performance.now();
      for (let i = 0; i < cuts.length - 1; i++) starts.push(start + i * 53);
      draw(start);
      canvas.dataset.ready = "";
      canvas.addEventListener("pointermove", bounce);
      canvas.addEventListener("pointerdown", bounce);
      canvas.addEventListener("pointerleave", leave);
    };
    strip.src = "/tv/clay-name-motion.webp";
    return () => {
      strip.onload = null;
      cancelAnimationFrame(request);
      canvas.removeEventListener("pointermove", bounce);
      canvas.removeEventListener("pointerdown", bounce);
      canvas.removeEventListener("pointerleave", leave);
      delete canvas.dataset.ready;
    };
  }, [reduced]);

  if (name !== "Mark Bennett Pineda") return <h1 className="portfolio-name">{name}</h1>;
  return (
    <h1 className="portfolio-name">
      <span className="sr-only forced-colors:not-sr-only">{name}</span>
      <span className="clay-name" aria-hidden="true">
        <Image src="/tv/clay-name.webp" alt={name} width={width} height={height} unoptimized loading="eager" draggable={false} />
        <canvas width={width} height={height} ref={surface} />
      </span>
    </h1>
  );
}
