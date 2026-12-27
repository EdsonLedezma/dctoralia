"use client";

import { Suspense, use } from "react";
import { useSearchParams } from "next/navigation";
import DashboardWrapper from "~/components/auth/DashboardWrapper";
import { ClinicalPatientView } from "~/components/clinical/clinical-patient-view";
import { ProductShell } from "~/components/shell/product-shell";

type Props = { params: Promise<{ patientId: string }> };

function ClinicalPatientPageContent({ params }: Props) {
  const { patientId } = use(params);
  const appointmentIntent = useSearchParams().get("appointmentId") ?? "";
  return (
    <DashboardWrapper allowedRoles={["DOCTOR"]}>
      <ProductShell role="DOCTOR">
        <main>
          <ClinicalPatientView
            patientId={patientId}
            appointmentIntent={appointmentIntent}
          />
        </main>
      </ProductShell>
    </DashboardWrapper>
  );
}

export default function ClinicalPatientPage(props: Props) {
  return (
    <Suspense fallback={<p className="p-5 text-sm">Preparando expediente…</p>}>
      <ClinicalPatientPageContent {...props} />
    </Suspense>
  );
}
