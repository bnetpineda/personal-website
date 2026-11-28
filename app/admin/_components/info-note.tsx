"use client";

import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoPopover } from "@/components/ui/info-popover";

/**
 * InfoNote's client half. The trigger button is built here, on the client: a trigger made on the server and handed
 * to a popover's `asChild` can arrive late in a large streamed page, and the view then fails to load.
 */
export function InfoNoteClient({ label, title, variant, align, children }: {
  label: string;
  title: string;
  variant: "text" | "icon";
  align: "start" | "center" | "end";
  children: ReactNode;
}) {
  const trigger =
    variant === "icon" ? (
      // Phones: pulled up and in so its 20px glyph sits on the label's line and the card's text edge.
      <Button variant="ghost" size="info" aria-label={label} className="max-lg:-mt-3.5 max-lg:-mr-3 max-lg:-mb-2">
        <Info />
      </Button>
    ) : (
      // Phones: pulled out by its padding on both sides, so its icon starts on the text edge at a row's start and its
      // words end on the card's edge at a row's end ("How this works" has one right edge on every page).
      <Button variant="ghost" size="sm" className="max-lg:-mx-2.5">
        <Info /> {label}
      </Button>
    );
  return (
    <InfoPopover trigger={trigger} title={title} align={align}>
      {children}
    </InfoPopover>
  );
}
