import type { Metadata } from "next";
import { LandingView } from "./_components/landing/landing-view";

export const metadata: Metadata = {
  title: "Docallia",
  description:
    "Organiza tu agenda, expediente y seguimiento de tus clientes en un solo lugar, con notificaciones y recordatorios automáticos que tus clientes sienten como un servicio de primera clase.",
};

export default function LandingPage() {
  return <LandingView />;
}
