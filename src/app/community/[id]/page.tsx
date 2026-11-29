import type { Metadata } from "next";
import { ReportDetail } from "@/components/community/report-detail";
import { communityAvailable, communityStore } from "@/lib/community/api";
import { uuidSchema } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const fallback: Metadata = { title: "Community report" };
  if (!uuidSchema.safeParse(id).success || !communityAvailable()) return fallback;
  try {
    const report = await communityStore().getReport(id, null);
    if (!report) return fallback;
    const place = [report.lga, report.stateName].filter(Boolean).join(", ");
    return {
      title: report.title,
      description: `Unverified community report from ${place}. ${report.body.slice(0, 140)}`,
      openGraph: { title: report.title, description: `Unverified community report from ${place}` },
      // A user post is not something we vouch for; keep it out of search results.
      robots: { index: false, follow: false },
    };
  } catch {
    return fallback;
  }
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReportDetail id={id} />;
}
