import "~/styles/globals.css";
import { AppAnalytics } from "~/components/providers/app-analytics";
import { type Metadata, type Viewport } from "next";
import Script from "next/script";
import { Geist, Geist_Mono } from "next/font/google";

import { ThemeColorSync } from "~/components/ui/theme-color-sync";
import Providers from "~/components/providers/Providers";
import { auth } from "~/server/auth";

export const metadata: Metadata = {
  title: "Docallia",
  applicationName: "Docallia",
  description: "Agenda y automatiza tu consultorio médico",
  icons: [{ rel: "icon", url: "/docallia-mark.png" }],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f7f8" },
    { media: "(prefers-color-scheme: dark)", color: "#101012" },
  ],
};

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

const themeBootstrap = `(()=>{try{const mode=localStorage.getItem("dopilot-theme")||"light";const dark=mode==="dark"||(mode==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);const root=document.documentElement;root.classList.toggle("dark",dark);root.classList.toggle("light",!dark);root.style.colorScheme=dark?"dark":"light"}catch{}})()`;

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await auth();
  return (
    <html
      lang="es-MX"
      suppressHydrationWarning
      className={`${geist.variable} ${geistMono.variable}`}
    >
      <body>
        <Script id="docallia-theme-bootstrap" strategy="beforeInteractive">
          {themeBootstrap}
        </Script>
        <Providers session={session}>{children}</Providers>
        <ThemeColorSync />
        <AppAnalytics />
      </body>
    </html>
  );
}
