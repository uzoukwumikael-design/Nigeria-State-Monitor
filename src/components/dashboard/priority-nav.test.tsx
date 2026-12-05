import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { PriorityNav } from "@/components/dashboard/priority-nav";

type Observer = { callback: () => void; target: Element | null };
const observers: Observer[] = [];

class FakeResizeObserver {
  private entry: Observer;
  constructor(callback: () => void) {
    this.entry = { callback, target: null };
    observers.push(this.entry);
  }
  observe(target: Element) {
    this.entry.target = target;
  }
  disconnect() {
    observers.splice(observers.indexOf(this.entry), 1);
  }
  unobserve() {}
}

const ITEMS = ["Overview", "Security", "Politics", "Infrastructure", "Economy"].map((label) => ({ key: label.toLowerCase(), label }));
let containerWidth = 1000;
const originalClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
const originalOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");

function Harness() {
  return (
    <PriorityNav
      ariaLabel="Primary"
      items={ITEMS}
      renderItem={(item) => <button type="button">{item.label}</button>}
      renderMore={(hidden) => (
        <button type="button" aria-label="More sections" data-hidden={hidden.map((item) => item.label).join(",")}>
          More
        </button>
      )}
    />
  );
}

beforeEach(() => {
  observers.length = 0;
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  // A pretend layout: the row is `containerWidth` wide, every item is 100px and the More control is 80px.
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => containerWidth });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get(this: HTMLElement) {
      return this.getAttribute("aria-label") === "More sections" ? 80 : 100;
    },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  containerWidth = 1000;
  if (originalClientWidth) Object.defineProperty(HTMLElement.prototype, "clientWidth", originalClientWidth);
  if (originalOffsetWidth) Object.defineProperty(HTMLElement.prototype, "offsetWidth", originalOffsetWidth);
});

const visibleLabels = () => within(screen.getByRole("navigation", { name: "Primary" })).getAllByRole("button").map((button) => button.textContent);

describe("PriorityNav", () => {
  it("shows every item, and no More control, when they all fit", () => {
    containerWidth = 1000;
    render(<Harness />);
    expect(visibleLabels()).toEqual(["Overview", "Security", "Politics", "Infrastructure", "Economy"]);
    expect(screen.queryByRole("button", { name: "More sections" })).not.toBeInTheDocument();
  });

  it("shows what fits and hands the rest to More, leaving room for the More control itself", () => {
    containerWidth = 350; // two items (202px) plus More (80px) fit; a third (304px + More) does not
    render(<Harness />);
    expect(visibleLabels()).toEqual(["Overview", "Security", "More"]);
    expect(screen.getByRole("button", { name: "More sections" })).toHaveAttribute("data-hidden", "Politics,Infrastructure,Economy");
  });

  it("shows only More when nothing fits, instead of clipping a half item", () => {
    containerWidth = 150;
    render(<Harness />);
    expect(visibleLabels()).toEqual(["More"]);
    expect(screen.getByRole("button", { name: "More sections" })).toHaveAttribute("data-hidden", "Overview,Security,Politics,Infrastructure,Economy");
  });

  it("adjusts when the window is resized, in both directions", () => {
    containerWidth = 350;
    render(<Harness />);
    expect(visibleLabels()).toEqual(["Overview", "Security", "More"]);
    containerWidth = 1000;
    act(() => observers.forEach((observer) => observer.callback()));
    expect(visibleLabels()).toEqual(["Overview", "Security", "Politics", "Infrastructure", "Economy"]);
    containerWidth = 450;
    act(() => observers.forEach((observer) => observer.callback()));
    expect(visibleLabels()).toEqual(["Overview", "Security", "Politics", "More"]);
  });

  it("keeps the hidden measuring copy out of the accessibility tree, so each item exists once for assistive technology", () => {
    containerWidth = 1000;
    const { container } = render(<Harness />);
    expect(screen.getAllByRole("button", { name: "Security" })).toHaveLength(1);
    const copy = container.querySelector("[aria-hidden='true']");
    expect(copy).not.toBeNull();
    expect(copy?.hasAttribute("inert")).toBe(true);
  });

  it("shows every item when nothing can be measured (no layout engine), rather than hiding any", () => {
    containerWidth = 0;
    render(<Harness />);
    expect(visibleLabels()).toHaveLength(5);
  });

  it("stops observing when it is removed", () => {
    const { unmount } = render(<Harness />);
    expect(observers).toHaveLength(1);
    unmount();
    expect(observers).toHaveLength(0);
  });
});
