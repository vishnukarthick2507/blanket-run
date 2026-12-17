import type { Metadata } from "next";
import { ShelterRequestDetail } from "@/components/shelter/ShelterRequestDetail";

export const metadata: Metadata = { title: "Request details" };

export default async function ShelterRequestDetailPage({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  const { requestId } = await params;
  return <ShelterRequestDetail requestId={requestId} />;
}
