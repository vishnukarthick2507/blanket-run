import type { Metadata } from "next";
import { DonorDonationDetail } from "@/components/donations/DonorDonationDetail";

export const metadata: Metadata = { title: "Donation details" };

export default async function DonationDetailPage({
  params,
}: {
  params: Promise<{ donationId: string }>;
}) {
  const { donationId } = await params;
  return <DonorDonationDetail donationId={donationId} />;
}
