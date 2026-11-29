"use client";

import { useId, useState } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/primitives";
import { CommunityApiError, reportProblem } from "@/lib/community/client";
import { PROBLEM_KINDS, PROBLEM_KIND_LABELS, type ProblemKind } from "@/lib/community/types";

export function ProblemForm({
  initialPostUrl,
  initialKind,
  contactEmail,
}: {
  initialPostUrl: string;
  initialKind: ProblemKind;
  contactEmail: string | null;
}) {
  const id = useId();
  const [kind, setKind] = useState<ProblemKind>(initialKind);
  const [message, setMessage] = useState("");
  const [postUrl, setPostUrl] = useState(initialPostUrl);
  const [contact, setContact] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await reportProblem({ kind, message, postUrl: postUrl || undefined, contact: contact || undefined, website });
      setSent(true);
    } catch (err) {
      setError(
        err instanceof CommunityApiError && err.code !== "COMMUNITY_UNAVAILABLE"
          ? err.message
          : contactEmail
            ? `The form is not available right now. Please email ${contactEmail} instead.`
            : "The form is not available right now. Please try again later.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <p role="status" className="flex items-start gap-2 rounded-md border border-positive/40 bg-positive/10 px-3 py-3 text-[13px] leading-relaxed text-positive">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>Thank you. We have your report and a reviewer will look at it. If you left contact details, we may reply there.</span>
      </p>
    );
  }

  const label = "block font-mono text-[9px] uppercase tracking-[0.08em] text-faint";
  return (
    <form className="space-y-3" onSubmit={(event) => void submit(event)} noValidate>
      <div className="space-y-1">
        <label htmlFor={`${id}-kind`} className={label}>What is this about?</label>
        <NativeSelect id={`${id}-kind`} value={kind} onChange={(event) => setKind(event.target.value as ProblemKind)} className="h-8 w-full text-[12px] normal-case tracking-normal">
          {PROBLEM_KINDS.map((value) => (
            <option key={value} value={value}>{PROBLEM_KIND_LABELS[value]}</option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <label htmlFor={`${id}-post`} className={label}>Link to the post (if there is one)</label>
        <Input id={`${id}-post`} value={postUrl} maxLength={300} onChange={(event) => setPostUrl(event.target.value)} placeholder="https://" inputMode="url" />
      </div>
      <div className="space-y-1">
        <label htmlFor={`${id}-message`} className={label}>Tell us what is wrong</label>
        <Textarea id={`${id}-message`} value={message} maxLength={2000} onChange={(event) => setMessage(event.target.value)} className="min-h-32" required />
        <p className="text-[10px] text-faint">{message.trim().length}/2000</p>
      </div>
      <div className="space-y-1">
        <label htmlFor={`${id}-contact`} className={label}>Your email or phone number (optional)</label>
        <Input id={`${id}-contact`} value={contact} maxLength={120} onChange={(event) => setContact(event.target.value)} autoComplete="email" />
        <p className="text-[10px] text-faint">Only our reviewers see this, and only so we can reply. Without it we cannot answer you.</p>
      </div>
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website<input tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} /></label>
      </div>
      {error ? <p role="alert" className="rounded-md border border-critical/40 bg-critical/10 px-3 py-2 text-[12px] text-critical">{error}</p> : null}
      <Button type="submit" variant="primary" disabled={busy || message.trim().length < 10}>
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
        Send report
      </Button>
    </form>
  );
}
