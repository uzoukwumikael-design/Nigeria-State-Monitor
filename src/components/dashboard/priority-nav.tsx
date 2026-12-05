"use client";

import { Fragment, useLayoutEffect, useRef, useState } from "react";

const GAP_PX = 2;
const FALLBACK_MORE_WIDTH = 76;

/**
 * Shows as many items as fit in the space it has and hands the rest to a "More" control, at any screen width.
 *
 * A hidden copy of every item is measured, so the real row never has to guess how wide a label is.
 * Before measurement (and where there is no layout engine, such as tests) every item is shown.
 */
export function PriorityNav<T extends { key: string }>({
  items,
  renderItem,
  renderMore,
  className,
  ariaLabel,
}: {
  items: T[];
  renderItem: (item: T) => React.ReactNode;
  /** Receives the items that did not fit. Also called once, with a placeholder, to measure the control. */
  renderMore: (hidden: T[]) => React.ReactNode;
  className?: string;
  ariaLabel: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState(items.length);
  const signature = items.map((item) => item.key).join("|");

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const measure = measureRef.current;
    if (!wrap || !measure) return;

    const compute = () => {
      const available = wrap.clientWidth;
      if (available <= 0) return;
      const nodes = Array.from(measure.children) as HTMLElement[];
      const widths = nodes.slice(0, items.length).map((node) => node.offsetWidth);
      const moreWidth = nodes[items.length]?.offsetWidth || FALLBACK_MORE_WIDTH;
      const total = widths.reduce((sum, width) => sum + width, 0) + GAP_PX * Math.max(0, widths.length - 1);
      if (total <= available) {
        setVisibleCount(items.length);
        return;
      }
      let used = 0;
      let count = 0;
      for (let index = 0; index < widths.length; index += 1) {
        const next = used + widths[index]! + (index > 0 ? GAP_PX : 0);
        if (next + GAP_PX + moreWidth <= available) {
          used = next;
          count = index + 1;
        } else {
          break;
        }
      }
      setVisibleCount(count);
    };

    compute();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(compute);
    observer.observe(wrap);
    void document.fonts?.ready.then(compute);
    return () => observer.disconnect();
    // The item list only changes by key; labels do not change width at runtime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const shown = items.slice(0, visibleCount);
  const hidden = items.slice(visibleCount);

  return (
    <div ref={wrapRef} className={className}>
      <nav aria-label={ariaLabel} className="flex items-center gap-0.5 overflow-hidden whitespace-nowrap">
        {shown.map((item) => (
          <Fragment key={item.key}>{renderItem(item)}</Fragment>
        ))}
        {hidden.length > 0 ? renderMore(hidden) : null}
      </nav>
      {/* Hidden copy used only to measure widths. Not in the accessibility tree and not clickable. */}
      <div
        ref={measureRef}
        aria-hidden
        inert
        className="pointer-events-none invisible absolute left-0 top-0 -z-10 flex gap-0.5 whitespace-nowrap"
      >
        {items.map((item) => (
          <Fragment key={item.key}>{renderItem(item)}</Fragment>
        ))}
        {/* Last child: a stand-in "More" control, so its width is reserved when something is hidden. */}
        {renderMore(items.slice(0, 1))}
      </div>
    </div>
  );
}
