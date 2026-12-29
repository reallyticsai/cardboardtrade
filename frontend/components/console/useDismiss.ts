"use client";

import { useEffect, useRef, type RefObject } from "react";

/** While `open`, calls `close` when the user presses Escape or presses anywhere outside `box`. Used by the alert bell and the chart hover boxes. */
export function useDismiss(box: RefObject<HTMLElement | null>, open: boolean, close: (by: "escape" | "outside") => void) {
  const latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") latest.current("escape"); };
    const press = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) latest.current("outside"); };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", press);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", press); };
  }, [open, box]);
}
