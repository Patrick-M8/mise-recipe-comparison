"use client";

import { type ReactNode, type RefObject, useLayoutEffect, useRef } from "react";

type FloatingPopoverProps = {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  placement?: "top" | "bottom";
  align?: "start" | "center" | "end";
  offset?: number;
  className?: string;
  role?: string;
  children: ReactNode;
};

const VIEWPORT_PADDING = 10;

export function FloatingPopover({
  anchorRef,
  open,
  placement = "bottom",
  align = "center",
  offset = 10,
  className = "",
  role = "tooltip",
  children,
}: FloatingPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const el = popoverRef.current;
    const anchor = anchorRef.current;
    if (!el || !anchor) return;

    if (typeof el.showPopover === "function") {
      try {
        if (!el.matches(":popover-open")) {
          el.showPopover();
        }
      } catch {
        // Ignore if already open or unsupported in the current environment.
      }
    }

    const updatePosition = () => {
      const a = anchor.getBoundingClientRect();
      const p = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      let left: number;
      if (align === "start") {
        left = a.left;
      } else if (align === "end") {
        left = a.right - p.width;
      } else {
        left = a.left + a.width / 2 - p.width / 2;
      }
      left = Math.max(
        VIEWPORT_PADDING,
        Math.min(vw - p.width - VIEWPORT_PADDING, left),
      );

      const belowTop = a.bottom + offset;
      const aboveTop = a.top - p.height - offset;
      let top: number;
      if (placement === "bottom") {
        top =
          belowTop + p.height <= vh - VIEWPORT_PADDING || aboveTop < VIEWPORT_PADDING
            ? Math.max(VIEWPORT_PADDING, Math.min(vh - p.height - VIEWPORT_PADDING, belowTop))
            : aboveTop;
      } else {
        top =
          aboveTop >= VIEWPORT_PADDING || belowTop + p.height > vh - VIEWPORT_PADDING
            ? Math.max(VIEWPORT_PADDING, aboveTop)
            : Math.min(vh - p.height - VIEWPORT_PADDING, belowTop);
      }

      el.style.left = `${Math.round(left)}px`;
      el.style.top = `${Math.round(top)}px`;
    };

    updatePosition();
    window.addEventListener("scroll", updatePosition, { passive: true, capture: true });
    window.addEventListener("resize", updatePosition, { passive: true });

    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
      if (typeof el.hidePopover === "function") {
        try {
          if (el.matches(":popover-open")) {
            el.hidePopover();
          }
        } catch {
          // Ignore teardown errors when element is already disconnected.
        }
      }
    };
  }, [align, anchorRef, offset, open, placement]);

  if (!open) return null;

  return (
    <div
      ref={popoverRef}
      popover="manual"
      className={className}
      role={role}
    >
      {children}
    </div>
  );
}
