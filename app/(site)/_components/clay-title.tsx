"use client";

import { useEffect, useRef } from "react";
import { clayTitleLayout, titleHeight, titleWidth } from "./tv/lettering";
import type { ModelUsage } from "./usage";

export function ClayTitle({ item }: { item: ModelUsage }) {
  const surface = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = surface.current;
    const title = clayTitleLayout(item.name);
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !title) return;

    const sheet = new window.Image();
    sheet.onload = () => {
      const cell = sheet.naturalWidth / 8;
      ctx.clearRect(0, 0, titleWidth, titleHeight);
      for (const { index, x, y } of title.tiles) {
        ctx.drawImage(sheet, index % 8 * cell, Math.floor(index / 8) * cell,
          cell, cell, x, y, title.size, title.size);
      }
      canvas.dataset.ready = "";
    };
    sheet.src = "/tv/clay-alphabet.webp";
    return () => {
      sheet.onload = null;
      delete canvas.dataset.ready;
    };
  }, [item.name]);

  return (
    <h3 title={item.model} className="recipe-title" data-long={item.name.length > 20}>
      <span>{item.name}</span>
      <canvas ref={surface} width={titleWidth} height={titleHeight} aria-hidden="true" />
    </h3>
  );
}
