import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { videoEnabled } from "~/server/domain/telemedicine/modality";
import { VideoConsultation } from "./video-consultation";

export const metadata: Metadata = {
  title: "Consulta por video | Docallia",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function VideoConsultationPage({
  params,
}: {
  params: Promise<{ appointmentId: string }>;
}) {
  const { appointmentId } = await params;
  if (!videoEnabled() || !z.string().cuid().safeParse(appointmentId).success)
    notFound();
  return <VideoConsultation appointmentId={appointmentId} />;
}
