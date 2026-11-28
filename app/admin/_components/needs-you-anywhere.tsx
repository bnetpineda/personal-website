"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { getInboxData } from "../_actions/notifications";
import { NeedsYou, NeedsYouBell, type InboxProps } from "./dashboard";
import { notify } from "./form";
import { INBOX_CHANGED } from "./notification-controls";

/**
 * Needs you in place on pages other than the Overview: its data loads when opened, so those pages
 * don't pay for it, and reloads while open when an alert is fixed or dismissed (the layout's count changes) or a
 * payee is sorted (inboxChanged: payees to sort aren't in the count). `alerts` is the layout's count, made the same
 * way as the Overview's (inboxCount), and the bell looks the same.
 */
export function NeedsYouAnywhere({ alerts }: { alerts: number }) {
  const [inbox, setInbox] = useState<InboxProps | null>(null);
  const [pending, startTransition] = useTransition();
  const open = inbox != null;
  const seen = useRef(alerts);
  const button = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  useEffect(() => {
    if (seen.current === alerts) return;
    seen.current = alerts;
    if (open) getInboxData().then(setInbox).catch(() => {});
  }, [alerts, open]);

  useEffect(() => {
    if (!open) return;
    const reload = () => {
      getInboxData().then(setInbox).catch(() => {});
    };
    window.addEventListener(INBOX_CHANGED, reload);
    return () => window.removeEventListener(INBOX_CHANGED, reload);
  }, [open]);

  // The sheet's own trigger unmounts with it, so put keyboard focus back on this button.
  useEffect(() => {
    if (open || !refocus.current) return;
    refocus.current = false;
    const active = document.activeElement;
    if (!active || active === document.body || !active.isConnected) button.current?.focus();
  }, [open]);

  if (inbox) {
    return (
      <NeedsYou
        {...inbox}
        defaultOpen
        onClosed={() => {
          refocus.current = true;
          setInbox(null);
        }}
      />
    );
  }
  return (
    <NeedsYouBell
      ref={button}
      count={alerts}
      pending={pending}
      disabled={pending}
      onClick={() => startTransition(async () => {
        try {
          setInbox(await getInboxData());
        } catch {
          notify({ ok: false, message: "Couldn't open Needs you. Try again." });
        }
      })}
    />
  );
}
