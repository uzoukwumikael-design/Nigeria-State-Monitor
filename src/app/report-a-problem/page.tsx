import type { Metadata } from "next";
import { LegalPage, Section } from "@/components/legal/legal-page";
import { ProblemForm } from "@/components/legal/problem-form";
import { legalConfig } from "@/lib/legal/config";
import { PROBLEM_KINDS, type ProblemKind } from "@/lib/community/types";

export const metadata: Metadata = {
  title: "Report a problem",
  description: "Report illegal content, a post about you, a privacy request, or a bug.",
};

// Read at request time so a link such as /report-a-problem?post=... can fill the form in.
export const dynamic = "force-dynamic";

export default async function ReportProblemPage({
  searchParams,
}: {
  searchParams: Promise<{ post?: string | string[]; kind?: string | string[] }>;
}) {
  const params = await searchParams;
  const c = legalConfig();
  const post = typeof params.post === "string" ? params.post.slice(0, 300) : "";
  const kindParam = typeof params.kind === "string" ? params.kind : "";
  const kind = (PROBLEM_KINDS as readonly string[]).includes(kindParam) ? (kindParam as ProblemKind) : "illegal_content";
  return (
    <LegalPage
      title="Report a problem"
      config={c}
      intro={
        <p>
          Use this to report illegal or dangerous content, a post about you that is false, private or unfair, a privacy
          request about your own data, or something broken. To flag an ordinary post quickly, use the Flag button on it
          instead.
        </p>
      }
    >
      <p role="note" className="rounded-md border border-critical/40 bg-critical/10 px-3 py-2 text-[12.5px] leading-relaxed text-critical">
        <strong>This is not an emergency line.</strong> If someone is in danger, call 112 (Nigeria’s national emergency
        number; coverage varies by state) or your local emergency services.
      </p>
      <Section id="form" title="Your report">
        <ProblemForm initialPostUrl={post} initialKind={kind} contactEmail={c.contactEmail} />
      </Section>
      {c.contactEmail ? (
        <Section id="email" title="Prefer email?">
          <p>
            You can also write to <a href={`mailto:${c.contactEmail}`}>{c.contactEmail}</a>. We aim to look at takedown
            requests within {c.takedownDays} {c.takedownDays === 1 ? "day" : "days"}.
          </p>
        </Section>
      ) : null}
    </LegalPage>
  );
}
