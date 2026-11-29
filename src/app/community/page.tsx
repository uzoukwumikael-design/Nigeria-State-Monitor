import type { Metadata } from "next";
import { Suspense } from "react";
import { CommunityPage } from "@/components/community/community-page";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Community reports",
  description:
    "Unverified reports from people across Nigeria's 36 states and the FCT. Post what is happening, vote, and say whether you support or disagree.",
};

export default function Page() {
  return (
    <Suspense fallback={null}>
      <CommunityPage />
    </Suspense>
  );
}
