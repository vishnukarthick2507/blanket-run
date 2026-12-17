import type { Metadata } from "next";
import { CentreVerifyDetail } from "@/components/centre/CentreVerifyDetail";

export const metadata: Metadata = { title: "Verify donation" };

export default async function CentreVerifyDetailPage({
  params,
}: {
  params: Promise<{ donationId: string }>;
}) {
  const { donationId } = await params;
  return <CentreVerifyDetail donationId={donationId} />;
}
