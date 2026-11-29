import type { Metadata } from "next";
import Link from "next/link";
import { Fill, LawyerNote, LegalPage, Section } from "@/components/legal/legal-page";
import { legalConfig } from "@/lib/legal/config";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Nigeria State Monitor collects, why, who sees it, and how long it is kept.",
};

export default function PrivacyPage() {
  const c = legalConfig();
  return (
    <LegalPage
      title="Privacy"
      config={c}
      intro={
        <p>
          This page explains what personal information the site collects, why, who can see it and how long it is kept.
          The site is run by <Fill value={c.operatorName} label="Operator name" />. We aim to follow Nigeria’s data
          protection law, the Nigeria Data Protection Act 2023.
        </p>
      }
    >
      <Section id="short" title="In short">
        <ul>
          <li>You can read the whole site without an account and without giving us anything.</li>
          <li>We do not run adverts, analytics or tracking, and the pages do not load fonts, maps or scripts from other companies.</li>
          <li>What you post is public. Your account is optional and has no email address.</li>
          <li>We do not sell personal information. The text of community posts is not sent to AI services.</li>
        </ul>
      </Section>

      <Section id="collect" title="What we collect and why">
        <ul>
          <li>
            <strong>What you post</strong> (reports, comments, votes, flags, photos and the display name you type). It
            is public, apart from flags and votes, which are only used to count and moderate. We need it to run the
            forum.
          </li>
          <li>
            <strong>A browser ID.</strong> The first time you post, vote, comment or flag, we store a random ID in a
            cookie called <code>nsm_cid</code> (one year). We keep only a scrambled (hashed) version of it. It lets
            this browser keep one vote per post, delete its own posts, and receive replies.
          </li>
          <li>
            <strong>Your account</strong>, if you make one: your username and a salted, scrambled version of your
            password (we cannot read your password). While you are signed in a cookie called <code>nsm_sid</code>{" "}
            (30 days) keeps you signed in; we keep only a scrambled version of it.
          </li>
          <li>
            <strong>Notices</strong> telling you about replies and about what happened to your posts.
          </li>
          <li>
            <strong>Photos</strong>, if photos are switched on. We remove the hidden location and camera details from
            every photo before storing it.
          </li>
          <li>
            <strong>Phone and browser notifications</strong>, only if you turn them on: the address your browser’s
            notification service gives us, so we can send you a reply alert.
          </li>
          <li>
            <strong>Problem reports</strong> you send: your message, the link you give, and any email or phone number
            you choose to add so we can reply. These are private to our reviewers.
          </li>
          <li>
            <strong>Your internet address (IP).</strong> We use it for a short time to limit how fast one place can
            post, to stop abuse. Our hosting provider may also keep it in its server logs.
          </li>
          <li>
            <strong>Settings on your device</strong>, such as your remembered display name and saved pages so the site
            works offline. These stay on your device.
          </li>
        </ul>
        <LawyerNote config={c}>
          Confirm the lawful basis for each purpose (for example consent, contract, legitimate interest), whether any
          notice is needed for the functional cookies above, and whether you must register with the Nigeria Data
          Protection Commission or appoint a data protection officer.
        </LawyerNote>
      </Section>

      <Section id="share" title="Who can see it, and who helps us run it">
        <p>
          Everything you post is visible to anyone. Our reviewers can see flags, problem reports and held posts. We
          use other companies to run the site, and they handle data for us: a hosting provider and a database provider,
          a service that counts requests to limit abuse (if switched on), your browser’s notification service (only if
          you turn on notifications), and a team chat tool our reviewers may use to be alerted (it receives a short
          excerpt of a post that needs review, never your account or contact details).
        </p>
        <p>
          We may share information with the authorities where the law requires it, or to protect people from serious
          harm.
        </p>
        <p>
          Some of these companies may store or process data outside Nigeria.
        </p>
        <LawyerNote config={c}>
          Name the actual providers you use, state where data is stored, and confirm what is needed for transfers
          outside Nigeria.
        </LawyerNote>
      </Section>

      <Section id="keep" title="How long we keep it">
        <ul>
          <li>Posts, comments and votes: until you delete them or we remove them.</li>
          <li>
            When you delete your own post or comment, its text is erased right away, unless it was flagged, in which
            case we keep it so reviewers can decide.
          </li>
          <li>Posts removed by reviewers: up to 90 days, then deleted.</li>
          <li>Notices: 60 days. Sign-in sessions: 30 days. Problem reports once handled: 180 days.</li>
          <li>
            Notification addresses: until you turn them off, or 30 days after they stop working.
          </li>
          <li>Your account: until you delete it. Then your username on old posts changes to “Anonymous”.</li>
        </ul>
      </Section>

      <Section id="rights" title="Your choices and rights">
        <ul>
          <li>You can delete your own posts, comments and photos at any time.</li>
          <li>
            You can delete your account from the account menu on the community pages (you need your password). That
            also removes your notices and notification devices, and changes your username on old posts to “Anonymous”.
          </li>
          <li>
            You can ask to see, correct or delete personal information we hold about you, or object to how we use
            it, through <Link href="/report-a-problem">Report a problem</Link> (choose “A privacy request”). We aim to
            reply within 30 days.
          </li>
          <li>You can complain to the Nigeria Data Protection Commission if you are unhappy with how we handle your information.</li>
        </ul>
        <LawyerNote config={c}>
          Confirm the list of rights and the response time you can keep, and check the complaint wording.
        </LawyerNote>
      </Section>

      <Section id="children" title="Children">
        <p>
          The forum is not for children under {c.minAge}. If you believe a child under {c.minAge} has posted or made an
          account, tell us through <Link href="/report-a-problem">Report a problem</Link> and we will remove it.
        </p>
      </Section>

      <Section id="security" title="Keeping it safe">
        <p>
          Passwords and browser IDs are stored only in scrambled form, the connection to the site is encrypted, and
          only authorised reviewers can see private reports. No system is perfectly secure, so please use a password you
          do not use anywhere else.
        </p>
      </Section>

      <Section id="changes" title="Changes and contact">
        <p>
          We will change this page if what we do changes; the date at the top shows the latest version.
        </p>
        <p>
          <Fill value={c.operatorName} label="Operator name" />
          <br />
          <Fill value={c.operatorAddress} label="Postal address" />
          <br />
          Email: <Fill value={c.contactEmail} label="Contact email" />
        </p>
      </Section>
    </LegalPage>
  );
}
