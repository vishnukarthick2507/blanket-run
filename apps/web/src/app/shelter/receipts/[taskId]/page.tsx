import type { Metadata } from "next";
import { ShelterReceiptDetail } from "@/components/shelter/ShelterReceiptDetail";

export const metadata: Metadata = { title: "Confirm delivery receipt" };

export default async function ShelterReceiptDetailPage({
  params,
}: {
  params: Promise<{ taskId: string }>;
}) {
  const { taskId } = await params;
  return <ShelterReceiptDetail taskId={taskId} />;
}
