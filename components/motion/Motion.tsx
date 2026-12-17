"use client";

import { LazyMotion } from "framer-motion";
import type { ReactNode } from "react";

/** Also called before caching the event show offline, so the chunk is in the offline copy. */
export const loadMotionFeatures = () => import("./features").then((m) => m.default);

/**
 * Wrap islands that animate with framer-motion's `m.*` components. The animation features (~30 KB) load
 * in their own chunk after hydration instead of with the page; content renders and works before that,
 * and simply starts animating once they arrive. `strict` makes a stray `motion.*` an error.
 */
export function Motion({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadMotionFeatures} strict>
      {children}
    </LazyMotion>
  );
}
