"use client";

import { useId, useState, useTransition } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { dismissNotifications } from "../_actions/notifications";
import { notify } from "./form";

/** Fired after a change inside Needs you that the bell's count doesn't show (a payee sorted, or put back). */
export const INBOX_CHANGED = "needs-you:changed";

/** Tells an open Needs you sheet away from the Overview (NeedsYouAnywhere) to load its lists again. */
export function inboxChanged() {
  window.dispatchEvent(new Event(INBOX_CHANGED));
}

/**
 * Hides an alert until the situation changes; the toast can bring it back. `text`: the phone's quiet "Dismiss" text
 * button at the start of the alert's action row, with the fix at the other end, under the thumb (an ✕ there would look
 * like the sheet's own close); otherwise a 44px ✕ in its own column beside the alert, kept apart from its fix.
 */
export function DismissNotificationButton({ keys, title, text = false }: { keys: string[]; title: string; text?: boolean }) {
  const [pending, startTransition] = useTransition();
  const dismiss = () =>
    startTransition(async () => {
      try {
        const result = await dismissNotifications(keys, true);
        notify(result, result.ok ? () => dismissNotifications(keys, false) : undefined);
      } catch {
        notify({ ok: false, message: "Couldn't save that change. Try again." });
      }
    });
  if (text) {
    return (
      <Button variant="ghost" size="sm" aria-label={`Dismiss ${title}`} disabled={pending} onClick={dismiss}>
        {pending && <Spinner />}
        Dismiss
      </Button>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Dismiss: ${title}`} disabled={pending} onClick={dismiss}>
          {pending ? <Spinner /> : <X />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>Dismiss</TooltipContent>
    </Tooltip>
  );
}

/**
 * An alert's sentence or two, muted under its title at the sheet's width, ending in "Details" when there's a technical
 * part (decision 9 of .mobile-ux/R5-SPEC.md: inline, not a row of its own). "Details" is a text link with a 44px touch
 * area, above the alert's own link; the details open under the sentence.
 */
export function AlertContext({ context, details }: { context: string | null; details: string | null }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!context && !details) return null;
  return (
    <>
      <p data-slot="item-description" className="text-sm leading-normal text-pretty text-muted-foreground">
        {context}
        {details && (
          <>
            {context && " "}
            <span className="relative z-10">
              <Button variant="link" size="inline" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
                {open ? "Hide details" : "Details"}
              </Button>
            </span>
          </>
        )}
      </p>
      {details && (
        <p id={id} hidden={!open} className="relative z-10 text-sm leading-normal text-pretty text-muted-foreground">
          {details}
        </p>
      )}
    </>
  );
}
