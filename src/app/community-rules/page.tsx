import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Section } from "@/components/legal/legal-page";
import { legalConfig } from "@/lib/legal/config";

export const metadata: Metadata = {
  title: "Community rules",
  description: "What you can and cannot post in Nigeria State Monitor's community reports.",
};

export default function CommunityRulesPage() {
  const c = legalConfig();
  return (
    <LegalPage
      title="Community rules"
      config={c}
      intro={
        <p>
          Community reports exist so people can tell each other what is happening where they are. They only work if
          people are honest, careful and kind. These rules are part of the <Link href="/terms">Terms of use</Link>.
        </p>
      }
    >
      <Section id="emergencies" title="Emergencies">
        <p>
          <strong>Do not use the site to ask for emergency help.</strong> If someone is in danger, call 112 (Nigeria’s
          national emergency number; coverage varies by state) or your local emergency services first.
        </p>
      </Section>

      <Section id="do" title="Please do">
        <ul>
          <li>Say what you saw yourself, and say clearly what you only heard from others.</li>
          <li>Give the place and the time, and link a news article or official post if you have one.</li>
          <li>Disagree with a claim, not with the person. Say why you support or disagree.</li>
          <li>Correct your post if you find out you were wrong, or delete it.</li>
        </ul>
      </Section>

      <Section id="dont" title="Please do not">
        <ul>
          <li>
            <strong>Share private information</strong>: phone numbers, email addresses, home addresses, ID, BVN, NIN
            or bank numbers, or private medical details about someone who can be identified. The site blocks phone
            numbers and email addresses in posts.
          </li>
          <li>
            <strong>Accuse a named private person</strong> of a crime or of wrongdoing. Describe what happened without
            naming or pointing at private people unless credible sources have already reported it.
          </li>
          <li>
            <strong>Threaten, encourage or celebrate violence</strong>, or attack people because of their tribe,
            religion, region, gender, disability or any other group they belong to.
          </li>
          <li>
            <strong>Post graphic images</strong>, nudity, or pictures of children or of victims. Only post photos you
            took or have permission to use.
          </li>
          <li>
            <strong>Spread false claims on purpose</strong>, including false claims about elections, health or
            disasters.
          </li>
          <li>
            <strong>Post spam, adverts, scams</strong>, or links that ask for money or personal details.
          </li>
          <li>
            <strong>Cheat the votes</strong>: no fake accounts, no asking friends to flood a post, no pretending to be
            someone else or an official body.
          </li>
        </ul>
      </Section>

      <Section id="moderation" title="What happens when something breaks the rules">
        <ul>
          <li>Some posts are held automatically for a person to check before they appear. This can be a mistake.</li>
          <li>Anyone can flag a post. Posts that many people flag are hidden until a reviewer decides.</li>
          <li>Reviewers can keep, hide or remove posts, and can close accounts for serious or repeated breaches.</li>
          <li>You are told when your post is held, hidden, removed or approved (see the Replies bell).</li>
        </ul>
        <p>
          Think we got it wrong, or a post is about you and is false or unfair? Use{" "}
          <Link href="/report-a-problem">Report a problem</Link>.
        </p>
      </Section>
    </LegalPage>
  );
}
