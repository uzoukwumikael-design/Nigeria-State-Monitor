import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import TermsPage from "@/app/terms/page";
import PrivacyPage from "@/app/privacy/page";
import CommunityRulesPage from "@/app/community-rules/page";
import ReportProblemPage from "@/app/report-a-problem/page";
import { LEGAL_LINKS } from "@/components/legal/legal-links";

afterEach(() => vi.unstubAllEnvs());

function stubComplete() {
  vi.stubEnv("NEXT_PUBLIC_OPERATOR_NAME", "Example Media Ltd");
  vi.stubEnv("NEXT_PUBLIC_OPERATOR_ADDRESS", "1 Example Road, Lagos");
  vi.stubEnv("NEXT_PUBLIC_CONTACT_EMAIL", "help@example.com");
  vi.stubEnv("NEXT_PUBLIC_LEGAL_REVIEWED", "yes");
}

describe("legal pages while they are still a draft", () => {
  it.each([
    ["Terms of use", TermsPage],
    ["Privacy", PrivacyPage],
    ["Community rules", CommunityRulesPage],
  ])("%s shows a draft banner and cross-links to the other pages", (title, Page) => {
    render(<Page />);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByTestId("draft-banner")).toHaveTextContent(/not been reviewed by a lawyer/i);
    const nav = screen.getByRole("navigation", { name: "Legal and safety" });
    for (const link of LEGAL_LINKS) {
      expect(nav.querySelector(`a[href="${link.href}"]`)).not.toBeNull();
    }
  });

  it("shows visible placeholders for the operator's details, and lawyer notes", () => {
    render(<TermsPage />);
    const placeholders = screen.getAllByTestId("legal-placeholder").map((node) => node.textContent);
    expect(placeholders).toContain("[Operator name not set]");
    expect(placeholders).toContain("[Contact email not set]");
    expect(screen.getAllByTestId("lawyer-note").length).toBeGreaterThan(3);
  });
});

describe("legal pages once complete and reviewed", () => {
  it("fills in the details and drops the draft banner, placeholders and lawyer notes", () => {
    stubComplete();
    for (const Page of [TermsPage, PrivacyPage]) {
      const { unmount } = render(<Page />);
      expect(screen.queryByTestId("draft-banner")).not.toBeInTheDocument();
      expect(screen.queryByTestId("legal-placeholder")).not.toBeInTheDocument();
      expect(screen.queryByTestId("lawyer-note")).not.toBeInTheDocument();
      expect(screen.getAllByText(/Example Media Ltd/).length).toBeGreaterThan(0);
      unmount();
    }
  });
});

describe("the pages say what the site really does", () => {
  it("the privacy page names the cookies, retention periods and the no-tracking position", () => {
    render(<PrivacyPage />);
    const text = document.body.textContent ?? "";
    for (const expected of ["nsm_cid", "nsm_sid", "90 days", "60 days", "30 days", "180 days", "do not run adverts, analytics or tracking", "not sent to AI"]) {
      expect(text).toContain(expected);
    }
  });

  it("every page points to 112 for emergencies and to the problem form", async () => {
    stubComplete();
    for (const Page of [TermsPage, CommunityRulesPage]) {
      const { unmount } = render(<Page />);
      expect(document.body.textContent).toContain("112");
      expect(document.querySelector('a[href="/report-a-problem"]')).not.toBeNull();
      unmount();
    }
    const element = await ReportProblemPage({ searchParams: Promise.resolve({}) });
    render(element);
    expect(document.body.textContent).toContain("112");
    expect(screen.getByRole("link", { name: "help@example.com" })).toHaveAttribute("href", "mailto:help@example.com");
  });

  it("the problem page can be opened already pointing at a post and a kind", async () => {
    const element = await ReportProblemPage({
      searchParams: Promise.resolve({ post: "https://nsm.example/community/abc", kind: "about_me" }),
    });
    render(element);
    expect(screen.getByLabelText(/link to the post/i)).toHaveValue("https://nsm.example/community/abc");
    expect(screen.getByLabelText(/what is this about/i)).toHaveValue("about_me");
  });

  it("ignores an unknown kind or a hostile link value type", async () => {
    const element = await ReportProblemPage({ searchParams: Promise.resolve({ kind: "<script>", post: ["a", "b"] }) });
    render(element);
    expect(screen.getByLabelText(/what is this about/i)).toHaveValue("illegal_content");
    expect(screen.getByLabelText(/link to the post/i)).toHaveValue("");
  });
});
