// PROTOTYPE (throwaway, issue #5 "Feed and notification look").
// Three structurally different feed layouts on the student dashboard, switched with ?variant=A|B|C.
// Stub data only, read-only. Delete from main once a variant is chosen.

import { useState } from "react";
import { AlertTriangle, BookOpen, Bell, ChevronDown, ChevronRight, Inbox } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader } from "~/components/ui/card";

export type FeedItem = {
  id: string;
  kind: "enrollment" | "refund";
  title: string;
  detail: string;
  when: string;
  // Feed item read state (opened in the feed)
  unread: boolean;
  // Notification state (seen once the list is opened)
  notifying: boolean;
};

export const STUB_FEED: FeedItem[] = [
  { id: "1", kind: "enrollment", title: "Enrollment granted", detail: "Introduction to TypeScript", when: "Today, 09:12", unread: true, notifying: true },
  { id: "2", kind: "refund", title: "Refund request approved", detail: "Advanced React Patterns, $79.00", when: "Today, 08:40", unread: true, notifying: true },
  { id: "3", kind: "refund", title: "Refund issued", detail: "Advanced React Patterns, $79.00", when: "Yesterday, 17:05", unread: false, notifying: false },
  { id: "4", kind: "enrollment", title: "Enrollment ended", detail: "Testing Fundamentals", when: "3 days ago", unread: false, notifying: false },
];

const ICON = { enrollment: BookOpen, refund: AlertTriangle } as const;

// ─── Variant A: flat list ───
// One card. A row per item, newest first. Unread rows are bold with a dot. One action clears the list.
export function VariantA({ items }: { items: FeedItem[] }) {
  const [readIds, setReadIds] = useState<string[]>([]);
  const isUnread = (i: FeedItem) => i.unread && !readIds.includes(i.id);
  const unreadCount = items.filter(isUnread).length;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <h2 className="text-lg font-semibold">Activity</h2>
        <Button variant="outline" size="sm" disabled={unreadCount === 0} onClick={() => setReadIds(items.map((i) => i.id))}>
          Mark all as read
        </Button>
      </CardHeader>
      <CardContent className="divide-y">
        {items.map((item) => {
          const Icon = ICON[item.kind];
          return (
            <div key={item.id} className="flex items-start gap-3 py-3">
              <span className={`mt-2 size-2 shrink-0 rounded-full ${isUnread(item) ? "bg-primary" : "bg-transparent"}`} />
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className={isUnread(item) ? "font-semibold" : "text-muted-foreground"}>{item.title}</p>
                <p className="text-sm text-muted-foreground">{item.detail}</p>
              </div>
              <span className="shrink-0 text-xs text-muted-foreground">{item.when}</span>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

// ─── Variant B: bell summary with collapsible groups ───
// A bell with a count sits on top. Items are grouped into "New" and "Earlier". Rows are one line each.
export function VariantB({ items }: { items: FeedItem[] }) {
  const [openGroup, setOpenGroup] = useState<"New" | "Earlier" | null>("New");
  const newItems = items.filter((i) => i.notifying);
  const earlier = items.filter((i) => !i.notifying);

  const Group = ({ label, list }: { label: "New" | "Earlier"; list: FeedItem[] }) => {
    const open = openGroup === label;
    return (
      <div className="border-t">
        <button className="flex w-full items-center justify-between py-2 text-sm font-medium" onClick={() => setOpenGroup(open ? null : label)}>
          <span>{label} ({list.length})</span>
          {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        </button>
        {open && (
          <ul className="space-y-1 pb-3">
            {list.map((item) => (
              <li key={item.id} className="flex items-baseline justify-between gap-3 text-sm">
                <span className={item.unread ? "font-medium" : ""}>{item.title}</span>
                <span className="text-xs text-muted-foreground">{item.when}</span>
              </li>
            ))}
            {list.length === 0 && <li className="text-sm text-muted-foreground">Nothing here.</li>}
          </ul>
        )}
      </div>
    );
  };

  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="flex items-center gap-2">
        <Bell className="size-5" />
        <span className="font-semibold">Notifications</span>
        {newItems.length > 0 && (
          <span className="ml-auto rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">{newItems.length} new</span>
        )}
      </div>
      <Group label="New" list={newItems} />
      <Group label="Earlier" list={earlier} />
    </div>
  );
}

// ─── Variant C: attention strip with a filtered timeline ───
// A strip says what needs attention. Below it, a vertical timeline with filter tabs.
export function VariantC({ items }: { items: FeedItem[] }) {
  const [filter, setFilter] = useState<"all" | "refund" | "enrollment">("all");
  const attention = items.filter((i) => i.notifying);
  const shown = filter === "all" ? items : items.filter((i) => i.kind === filter);
  const tabs: ("all" | "refund" | "enrollment")[] = ["all", "refund", "enrollment"];

  return (
    <div className="space-y-4">
      {attention.length > 0 && (
        <div className="flex items-center justify-between rounded-lg bg-primary/10 px-4 py-3">
          <p className="text-sm">
            <Inbox className="mr-2 inline size-4" />
            {attention.length} update{attention.length > 1 ? "s" : ""} since your last visit
          </p>
          <Button size="sm" variant="ghost" onClick={() => setFilter("all")}>
            Open feed
          </Button>
        </div>
      )}
      <div className="flex gap-2">
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => setFilter(t)}
            className={`rounded-full px-3 py-1 text-sm capitalize ${filter === t ? "bg-foreground text-background" : "border text-muted-foreground"}`}
          >
            {t === "all" ? "All" : t === "refund" ? "Refunds" : "Enrollments"}
          </button>
        ))}
      </div>
      <ol className="relative ml-2 border-l">
        {shown.map((item) => {
          const Icon = ICON[item.kind];
          return (
            <li key={item.id} className="relative pb-5 pl-6">
              <span className={`absolute -left-[5px] top-1.5 size-2.5 rounded-full ${item.notifying ? "bg-primary" : "bg-muted-foreground/40"}`} />
              <div className="flex items-center gap-2">
                <Icon className="size-4 text-muted-foreground" />
                <p className="font-medium">{item.title}</p>
              </div>
              <p className="text-sm text-muted-foreground">
                {item.detail} · {item.when}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export const FEED_VARIANTS = [
  { key: "A", name: "Flat list", component: VariantA },
  { key: "B", name: "Bell summary", component: VariantB },
  { key: "C", name: "Timeline with strip", component: VariantC },
] as const;
