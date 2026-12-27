import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { DopilotBrand } from "~/components/brand/dopilot-brand";
import { privacyNoticeSchema, privacyNoticeSections } from "~/lib/legal/clinic-privacy";
import { db } from "~/server/db";
import { ArcoRequestForm } from "./_components/arco-request-form";

async function latestNotice(slug: string) {
  const notice = await db.clinicPrivacyNotice.findFirst({
    where: { clinic: { slug } },
    orderBy: { version: "desc" },
    select: { version: true, publishedAt: true, sections: true },
  });
  if (!notice) return null;
  const fields = privacyNoticeSchema.safeParse(notice.sections);
  return fields.success ? { ...notice, fields: fields.data } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ clinicSlug: string }> }): Promise<Metadata> {
  const notice = await latestNotice((await params).clinicSlug);
  return { title: notice ? `Aviso de privacidad · ${notice.fields.name}` : "Aviso de privacidad" };
}

export default async function ClinicPrivacyPage({ params }: { params: Promise<{ clinicSlug: string }> }) {
  const { clinicSlug } = await params;
  const notice = await latestNotice(clinicSlug);
  if (!notice) notFound();

  return (
    <main className="bg-background text-foreground min-h-dvh px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto w-full max-w-[720px] space-y-8">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/"
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -ml-2 inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Volver
          </Link>
          <DopilotBrand className="h-8 w-[82px]" />
        </div>

        <article className="border-border bg-card rounded-[20px] border p-6 sm:p-8">
          <h1 className="text-[28px] leading-[1.15] font-semibold tracking-[-0.035em]">
            Aviso de privacidad
          </h1>
          <p className="text-muted-foreground mt-2 text-[13px]">
            {notice.fields.name} · Versión {notice.version} · Publicada el{" "}
            {notice.publishedAt.toLocaleDateString("es-MX", { dateStyle: "long", timeZone: "America/Mexico_City" })}
          </p>
          <div className="mt-6 space-y-6 text-sm leading-6">
            {privacyNoticeSections(notice.fields).map((section) => (
              <section key={section.title} className="space-y-2">
                <h2 className="text-foreground text-base font-semibold">{section.title}</h2>
                {section.content.map((paragraph) => (
                  <p key={paragraph} className="text-muted-foreground whitespace-pre-line">{paragraph}</p>
                ))}
              </section>
            ))}
          </div>
        </article>

        <section id="derechos-arco" className="border-border bg-card rounded-[20px] border p-6 sm:p-8">
          <h2 className="text-lg font-semibold">Ejercer tus derechos ARCO</h2>
          <p className="text-muted-foreground mt-2 text-sm leading-6">
            Solicita acceso, rectificación, cancelación u oposición, o revoca tu consentimiento. Si tienes
            cuenta de paciente, también puedes hacerlo desde tu portal.
          </p>
          <ArcoRequestForm clinicSlug={clinicSlug} />
        </section>
      </div>
    </main>
  );
}
