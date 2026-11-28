"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Switch } from "@/components/ui/switch";

/**
 * An income category counted in gross receipts or left out, on phones. The switch's touch area covers its
 * row (the nearest positioned ancestor), and its thumb says the state, not only its colour. Turning it
 * replaces the page's `?skip=` the way the desktop chips' links do, keeping the scroll position.
 */
export function ReceiptSwitch({ name, counted, href }: { name: string; counted: boolean; href: string }) {
  const router = useRouter();
  const [on, setOn] = useOptimistic(counted);
  const [, startTransition] = useTransition();
  return (
    <Switch
      checked={on}
      aria-label={`Count ${name} as receipts`}
      className="after:absolute after:inset-0"
      onCheckedChange={(next) =>
        startTransition(() => {
          setOn(next);
          router.replace(href, { scroll: false });
        })
      }
    />
  );
}
