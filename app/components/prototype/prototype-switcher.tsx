// PROTOTYPE (throwaway, issue #5). Floating variant switcher. Dev builds only.
// Arrow buttons and ← → keys change ?variant=, so the choice is shareable and reload-stable.

import { useEffect } from "react";
import { useSearchParams } from "react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";

type Props = { variants: { key: string; name: string }[]; current: string };

export function PrototypeSwitcher({ variants, current }: Props) {
  const [, setSearchParams] = useSearchParams();
  const index = Math.max(0, variants.findIndex((v) => v.key === current));
  const active = variants[index];

  const go = (delta: number) => {
    const next = variants[(index + delta + variants.length) % variants.length];
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set("variant", next.key);
        return params;
      },
      { replace: true, preventScrollReset: true },
    );
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!import.meta.env.DEV) return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-foreground px-2 py-1 text-background shadow-lg">
      <button aria-label="Previous variant" onClick={() => go(-1)} className="rounded-full p-1 hover:bg-background/20">
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-40 px-2 text-center text-sm">
        {active.key} ({active.name})
      </span>
      <button aria-label="Next variant" onClick={() => go(1)} className="rounded-full p-1 hover:bg-background/20">
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}
