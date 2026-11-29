"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Scroll-in reveal: fades/slides children up when they enter the viewport.
 * DOM-attribute driven (no state), one-shot. Children are server-rendered; the
 * hidden state is pure CSS (`.fw-reveal` in globals.css) that only touches
 * opacity/transform and only applies under prefers-reduced-motion:
 * no-preference, so reduced-motion users see content immediately.
 */
export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.dataset.visible = "true";
          io.disconnect();
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-visible="false"
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
      className={cn("fw-reveal", className)}
    >
      {children}
    </div>
  );
}
