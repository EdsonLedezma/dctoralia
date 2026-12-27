import DashboardWrapper from "~/components/auth/DashboardWrapper";
import { ProductShell } from "~/components/shell/product-shell";
import { PatientPrivacyView } from "./_components/patient-privacy-view";

export default function PatientPrivacyPage() {
  return (
    <DashboardWrapper allowedRoles={["PATIENT"]}>
      <ProductShell role="PATIENT">
        <PatientPrivacyView />
      </ProductShell>
    </DashboardWrapper>
  );
}
