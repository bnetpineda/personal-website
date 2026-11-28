import { cookies } from "next/headers";
import { after } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { getRecurring } from "@/lib/dal";
import { todayManila } from "@/lib/finance/dates";
import { groupAlerts } from "@/lib/finance/notifications";
import { getNotifications } from "@/lib/finance/notifications-dal";
import { dueOccurrences } from "@/lib/finance/recurrence";
import { postDueRecurringQuietly } from "@/lib/finance/service";
import { inboxCount } from "../_components/dashboard";
import { PRIVACY_COOKIE } from "../_components/nav";
import { StatementDropZone } from "../_components/import-controls";
import { Shell } from "../_components/shell";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await requireAdmin();
  // Catch up on recurring entries due today if the 06:00 cron hasn't posted them yet
  // (e.g. opening the app after midnight). Shows up on the next navigation.
  after(postDueRecurringQuietly);
  const [cookieStore, notifications, recurring] = await Promise.all([
    cookies(),
    // A failed count must never take the page down with it.
    getNotifications().catch(() => []),
    getRecurring().catch(() => []),
  ]);
  // The bell's count on every other page, made like the Overview's: alerts and items to confirm (payees to sort are
  // routine filing: the sheet lists them, but they don't raise the bell).
  const alerts = inboxCount({ groups: groupAlerts(notifications.filter((alert) => !alert.dismissed)), due: dueOccurrences(recurring, todayManila()) });

  return <Shell initialPrivate={cookieStore.get(PRIVACY_COOKIE)?.value === "1"} alerts={alerts}>
    {children}
    {/* Statements dropped on any admin page import from whichever bank they are. */}
    <StatementDropZone />
  </Shell>;
}
