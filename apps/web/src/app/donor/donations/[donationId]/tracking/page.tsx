import type { Metadata } from "next";
import { DonorDonationTracking } from "@/components/donations/DonorDonationDetail";

export const metadata: Metadata = { title: "Donation status" };

export default async function DonationTrackingPage({
  params,
}: {
  params: Promise<{ donationId: string }>;
}) {
  const { donationId } = await params;
  return <DonorDonationTracking donationId={donationId} />;
}
