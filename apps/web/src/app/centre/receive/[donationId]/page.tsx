import type { Metadata } from "next";
import { CentreReceiveDetail } from "@/components/centre/CentreReceiveDetail";

export const metadata: Metadata = { title: "Receive donation" };

export default async function CentreReceiveDetailPage({
  params,
}: {
  params: Promise<{ donationId: string }>;
}) {
  const { donationId } = await params;
  return <CentreReceiveDetail donationId={donationId} />;
}
