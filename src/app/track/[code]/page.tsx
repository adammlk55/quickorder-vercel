import { TrackingExperience } from "@/components/quickorder";

export default async function TrackPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <TrackingExperience code={code} />;
}
