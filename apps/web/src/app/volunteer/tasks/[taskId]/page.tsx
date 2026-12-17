import type { Metadata } from "next";
import { VolunteerTaskDetail } from "@/components/volunteer/VolunteerTaskDetail";

export const metadata: Metadata = { title: "Delivery task" };

export default async function VolunteerTaskPage({
  params,
}: {
  params: Promise<{ taskId: string }>;
}) {
  const { taskId } = await params;
  return <VolunteerTaskDetail taskId={taskId} />;
}
