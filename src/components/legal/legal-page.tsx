import Link from "next/link";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { LegalLinks } from "@/components/legal/legal-links";
import { legalConfig, type LegalConfig } from "@/lib/legal/config";

/** The value, or a clearly visible placeholder that the go-live check also reports. */
export function Fill({ value, label }: { value: string | null; label: string }) {
  if (value) return <>{value}</>;
  return (
    <mark className="rounded bg-warning/20 px-1 font-mono text-[0.9em] text-warning" data-testid="legal-placeholder">
      [{label} not set]
    </mark>
  );
}

/** Only shown while the pages are a draft: points your lawyer at the decisions that are theirs to make. */
export function LawyerNote({ config, children }: { config: LegalConfig; children: React.ReactNode }) {
  if (config.reviewed) return null;
  return (
    <aside className="my-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[11.5px] leading-relaxed text-warning" data-testid="lawyer-note">
      <strong className="font-semibold">For your lawyer:</strong> {children}
    </aside>
  );
}

export function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h2 id={id} className="text-[15px] font-semibold text-ink">{title}</h2>
      <div className="space-y-2 text-[13px] leading-relaxed text-muted [&_a]:text-info [&_a]:underline [&_li]:ml-4 [&_li]:list-disc [&_strong]:text-ink [&_ul]:space-y-1">
        {children}
      </div>
    </section>
  );
}

export function LegalPage({
  title,
  intro,
  children,
  config = legalConfig(),
}: {
  title: string;
  intro?: React.ReactNode;
  children: React.ReactNode;
  config?: LegalConfig;
}) {
  return (
    <main className="mx-auto min-h-dvh max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
      <Link href="/" className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.08em] text-faint hover:text-muted">
        <ArrowLeft className="size-3" aria-hidden /> National dashboard
      </Link>
      <header className="mt-3 space-y-2 border-b border-line pb-4">
        <h1 className="text-[22px] font-semibold text-ink">{title}</h1>
        <p className="font-mono text-[10px] text-faint">Last updated {config.lastUpdated}</p>
        {intro ? <div className="text-[13px] leading-relaxed text-muted">{intro}</div> : null}
        {!config.reviewed ? (
          <p role="note" className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[11.5px] leading-relaxed text-warning" data-testid="draft-banner">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              <strong>Draft.</strong> This page has not been reviewed by a lawyer yet and must not be treated as final.
              The site owner should have it reviewed, fill in the highlighted details, then turn this notice off.
            </span>
          </p>
        ) : null}
      </header>
      <div className="mt-5 space-y-6">{children}</div>
      <footer className="mt-10 border-t border-line pt-4">
        <LegalLinks />
      </footer>
    </main>
  );
}
