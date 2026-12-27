import { z } from "zod";

const paragraph = z.string().trim().min(1).max(2500);
export const privacyNoticeFields = {
  name: "Nombre o razón social del responsable",
  address: "Domicilio del responsable",
  contact: "Contacto de privacidad",
  data: "Datos personales y datos sensibles",
  primary: "Finalidades primarias",
  secondary: "Finalidades secundarias",
  transfers: "Transferencias y consentimiento",
  limitations: "Limitación del uso o divulgación",
  arco: "Procedimiento para ejercer derechos ARCO",
  revocation: "Revocación del consentimiento",
  changes: "Comunicación de cambios",
} as const;

export const privacyNoticeSchema = z.object({
  name: z.string().trim().min(1).max(250),
  address: paragraph,
  contact: paragraph,
  data: paragraph,
  primary: paragraph,
  secondary: paragraph,
  transfers: paragraph,
  limitations: paragraph,
  arco: paragraph,
  revocation: paragraph,
  changes: paragraph,
}).strict();

export type PrivacyNotice = z.infer<typeof privacyNoticeSchema>;

export function clinicPrivacyTemplate(name: string, address: string, contact: string): PrivacyNotice {
  return {
    name, address, contact,
    data: "Tratamos datos de identificación, contacto y citas. Los datos sobre el estado de salud, antecedentes, diagnósticos, estudios y tratamientos son datos personales sensibles. Para los datos sensibles recabamos el consentimiento expreso y por escrito cuando es exigible.",
    primary: "Usamos los datos para agendar y dar seguimiento a consultas, prestar atención médica, integrar y conservar el expediente clínico, tramitar pagos y cumplir obligaciones legales. Docallia presta servicios tecnológicos como encargado y trata los datos conforme a las instrucciones del responsable.",
    secondary: "No tratamos los datos para finalidades secundarias.",
    transfers: "Realizamos las transferencias exigidas por ley a las autoridades competentes. Cualquier otra transferencia se informará y se solicitará el consentimiento cuando sea exigible.",
    limitations: "Puedes solicitar la limitación del uso o divulgación de tus datos a través de nuestro contacto de privacidad.",
    arco: "Puedes solicitar acceso, rectificación, cancelación u oposición mediante el formulario de esta página o a través de nuestro contacto de privacidad. Incluye tu nombre, un medio de respuesta, el derecho que deseas ejercer y la descripción de los datos. Te indicaremos cómo acreditar tu identidad o representación y, en su caso, aportar documentación.",
    revocation: "Puedes revocar el consentimiento mediante el mismo formulario o contacto de privacidad. La revocación procede hacia el futuro, con los límites establecidos por la ley y las obligaciones de conservación aplicables.",
    changes: "Publicaremos la versión vigente en esta página. Cuando corresponda, te comunicaremos el cambio por los medios de contacto que nos hayas proporcionado y recabaremos el consentimiento aplicable.",
  };
}


export const LEGAL_REVIEW_WARNING =
  "Esta plantilla es un punto de partida y requiere revisión legal antes de publicarse. Ajusta las finalidades, transferencias y medios de contacto a la operación real de tu clínica.";

/** Orders the notice for display. The responsible party's identity always comes first. */
export function privacyNoticeSections(notice: PrivacyNotice) {
  return [
    {
      title: "Identidad y domicilio del responsable",
      content: [`${notice.name} es responsable del tratamiento de tus datos personales.`, `Domicilio: ${notice.address}`],
    },
    { title: privacyNoticeFields.contact, content: [notice.contact] },
    ...(["data", "primary", "secondary", "transfers", "limitations", "arco", "revocation", "changes"] as const)
      .map((key) => ({ title: privacyNoticeFields[key], content: [notice[key]] })),
  ];
}

export function clinicPrivacyHref(slug: string) {
  return `/privacidad/${encodeURIComponent(slug)}`;
}
