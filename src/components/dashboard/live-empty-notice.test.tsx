import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { LiveEmptyNotice } from "@/components/dashboard/live-empty-notice";

describe("LiveEmptyNotice", () => {
  it("explains an empty live site in plain words, without any demo wording", () => {
    render(<LiveEmptyNotice mode="production" eventCount={0} />);
    const notice = screen.getByTestId("live-empty-notice");
    expect(notice).toHaveTextContent(/no reports published yet/i);
    expect(notice).toHaveTextContent(/not that nothing is happening/i);
    expect(notice).not.toHaveTextContent(/demo|fictional/i);
  });

  it("disappears once anything is published, and never appears for demo data", () => {
    const { container, rerender } = render(<LiveEmptyNotice mode="production" eventCount={1} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<LiveEmptyNotice mode="demo" eventCount={0} />);
    expect(container).toBeEmptyDOMElement();
  });
});
