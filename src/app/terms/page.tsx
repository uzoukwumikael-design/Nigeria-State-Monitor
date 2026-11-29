import type { Metadata } from "next";
import Link from "next/link";
import { Fill, LawyerNote, LegalPage, Section } from "@/components/legal/legal-page";
import { legalConfig } from "@/lib/legal/config";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The rules for using Nigeria State Monitor and its community reports.",
};

export default function TermsPage() {
  const c = legalConfig();
  return (
    <LegalPage
      title="Terms of use"
      config={c}
      intro={
        <p>
          These terms are the agreement between you and <Fill value={c.operatorName} label="Operator name" /> (“we”)
          about using Nigeria State Monitor (“the site”). By using the site you accept them. If you do not accept
          them, please do not use the site.
        </p>
      }
    >
      <Section id="about" title="1. What the site is">
        <p>
          The site shows news and data about Nigeria collected from public sources, and a Community Reports forum
          where people post their own reports. It is for information only. It is not advice and it is not an
          emergency service.
        </p>
        <p>
          <strong>If someone is in danger, call 112</strong> (Nigeria’s national emergency number; coverage and
          response times vary by state) or your local emergency services. Do not use the site to ask for emergency help.
        </p>
      </Section>

      <Section id="who" title="2. Who may use it">
        <p>
          You must be at least {c.minAge} years old to post, comment, vote or create an account. Reading the site is
          open to everyone. If you are under {c.minAge}, please do not post or create an account.
        </p>
        <LawyerNote config={c}>
          Confirm the minimum age and whether parental consent is required for younger users under the Nigeria Data
          Protection Act 2023 and any child-protection rules that apply.
        </LawyerNote>
      </Section>

      <Section id="accounts" title="3. Accounts">
        <p>
          An account is optional. You choose a username and a password. Keep your password safe: <strong>we cannot
          reset a forgotten password</strong>, because we do not hold an email address for you. You are responsible for
          what is done with your account. Tell us if you think someone else is using it.
        </p>
      </Section>

      <Section id="content" title="4. What you post">
        <p>
          You keep ownership of what you post. By posting you give us a non-exclusive, worldwide, free licence to
          store it, show it on the site, and let people share links to it, for as long as it stays on the site.
        </p>
        <p>
          You promise that you have the right to post it, that it is lawful, and that photos are your own or you have
          permission to use them. You are responsible for what you post. Posts are public and appear under your
          username or display name (or “Anonymous”).
        </p>
        <LawyerNote config={c}>
          Check the content licence wording, and whether the site needs a statement about user liability and about
          posts that name or describe identifiable people.
        </LawyerNote>
      </Section>

      <Section id="rules" title="5. Rules">
        <p>
          You must follow the <Link href="/community-rules">Community rules</Link>. They are part of these terms.
        </p>
      </Section>

      <Section id="moderation" title="6. How we moderate">
        <p>
          Posts normally appear straight away, before anyone has read them. We do not promise to read everything, and
          we are not responsible for checking every post. We use automatic checks that hold some posts for review, and
          they can be wrong. People can flag posts, and our reviewers decide what to keep, hide or remove.
        </p>
        <p>
          We may hide or remove any post, photo or comment, and may close an account, at any time, especially for
          breaking the rules or to follow the law. We may keep removed content for up to 90 days (for example as
          evidence) and then delete it. If you think we got it wrong, tell us through{" "}
          <Link href="/report-a-problem">Report a problem</Link>.
        </p>
      </Section>

      <Section id="reliance" title="7. Community reports are not verified">
        <p>
          Community reports, votes and comments are opinions and claims from other people. We do not verify them.
          Votes and comments do not make a report true or false. Do not rely on them for decisions about your safety,
          money, health or legal position. Check with official or trusted sources.
        </p>
      </Section>

      <Section id="sources" title="8. News and data from other sources">
        <p>
          News headlines, short excerpts and data on the site come from other organisations and are linked back to
          their sources. They belong to their owners. If you own content shown here and want it changed or removed,
          contact us using the details below.
        </p>
      </Section>

      <Section id="links" title="9. Links to other sites">
        <p>
          The site links to websites we do not control. We are not responsible for them. Links in community posts are
          added by users and are not endorsed by us.
        </p>
      </Section>

      <Section id="takedown" title="10. Reporting illegal content or a post about you">
        <p>
          To report illegal or dangerous content, or a post about you that is false, private or unfair, use{" "}
          <Link href="/report-a-problem">Report a problem</Link>. We aim to look at takedown requests within{" "}
          {c.takedownDays} {c.takedownDays === 1 ? "day" : "days"}. We may share information with the authorities
          where the law requires it.
        </p>
        <LawyerNote config={c}>
          Confirm the response time you can really keep, any legal timelines for takedown or right of reply, and what
          you will do when the authorities ask for user information.
        </LawyerNote>
      </Section>

      <Section id="availability" title="11. Availability and changes">
        <p>
          We try to keep the site running but do not promise it will always be available, complete or free of
          mistakes. We may change, pause or stop any part of it.
        </p>
      </Section>

      <Section id="liability" title="12. Our responsibility">
        <p>
          The site is provided “as it is”. To the extent the law allows, we are not responsible for what users post,
          for mistakes or gaps in news and data, or for loss or harm caused by relying on the site. Nothing in these
          terms limits anything the law does not allow us to limit.
        </p>
        <LawyerNote config={c}>
          This section must be written or approved by a lawyer. It is a plain-language placeholder only.
        </LawyerNote>
      </Section>

      <Section id="law" title="13. Law that applies">
        <p>
          These terms are governed by {c.governingLaw}. Disputes go to the courts that have authority under that law.
        </p>
        <LawyerNote config={c}>Confirm the governing law and which courts should handle disputes.</LawyerNote>
      </Section>

      <Section id="changes" title="14. Changes to these terms">
        <p>
          We may update these terms. The date at the top shows when they last changed. If you keep using the site after
          a change, you accept the new terms.
        </p>
      </Section>

      <Section id="contact" title="15. Who we are and how to reach us">
        <p>
          <Fill value={c.operatorName} label="Operator name" />
          <br />
          <Fill value={c.operatorAddress} label="Postal address" />
          <br />
          Email: <Fill value={c.contactEmail} label="Contact email" />
        </p>
        <p>
          You can also use <Link href="/report-a-problem">Report a problem</Link>.
        </p>
      </Section>
    </LegalPage>
  );
}
