"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

// The Blender poses are packed in five columns. Hold on the crouch, the
// airborne pancake, the catch and the wink. The resting pose is a small still.
const holds = [
  80, 80, 133, 70, 67, 72, 72, 72, 72, 83,
  150, 100, 88, 72, 65, 130, 83, 85, 166, 91,
];
const width = 640;
const height = 560;

export function ClayChef({ slide, reduced, onFlip }: {
  slide: number;
  reduced: boolean;
  onFlip: () => void;
}) {
  const surface = useRef<HTMLCanvasElement>(null);
  const replay = useRef<() => void>(null);

  useEffect(() => {
    const canvas = surface.current;
    if (!canvas || reduced) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const poses = new window.Image();
    let timer: number;
    const rest = () => {
      window.clearTimeout(timer);
      delete canvas.dataset.playing;
    };
    const draw = (frame: number) => {
      if (frame === holds.length || document.hidden) return rest();
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(poses, frame % 5 * width, Math.floor(frame / 5) * height,
        width, height, 0, 0, width, height);
      timer = window.setTimeout(() => draw(frame + 1), holds[frame]);
    };
    poses.onload = () => {
      replay.current = () => {
        window.clearTimeout(timer);
        canvas.dataset.playing = "";
        draw(0);
      };
      canvas.dataset.ready = "";
      replay.current();
    };
    poses.src = "/tv/chef-flip.webp";
    document.addEventListener("visibilitychange", rest);
    return () => {
      document.removeEventListener("visibilitychange", rest);
      poses.onload = null;
      replay.current = null;
      delete canvas.dataset.ready;
      rest();
    };
  }, [reduced]);

  useEffect(() => { replay.current?.(); }, [slide]);

  return (
    <div className="clay-chef">
      <Image src="/tv/chef-still.webp" alt="Sunny the clay duck with a smiling pancake in a tiny skillet"
        width={width} height={height} unoptimized loading="eager" draggable={false} />
      <canvas ref={surface} width={width} height={height} aria-hidden="true" />
      {!reduced && (
        <Button type="button" variant="chef" size="studio" aria-label="Flip the pancake"
          onClick={() => { replay.current?.(); onFlip(); }}>
          <span aria-hidden="true">
            Flip me!
            <svg viewBox="0 0 52 56" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 3c34 8 47 32 9 48m2-14-4 15 16-1" />
            </svg>
          </span>
        </Button>
      )}
    </div>
  );
}
