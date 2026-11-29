import Link from "next/link";
import { cn } from "@/lib/utils";

export const LEGAL_LINKS = [
  { href: "/terms", label: "Terms of use" },
  { href: "/privacy", label: "Privacy" },
  { href: "/community-rules", label: "Community rules" },
  { href: "/report-a-problem", label: "Report a problem" },
] as const;

/** One consistent row of links to the pages every public site needs. */
export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Legal and safety" className={cn("flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] text-faint", className)}>
      {LEGAL_LINKS.map((link) => (
        <Link key={link.href} href={link.href} className="hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-info">
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
