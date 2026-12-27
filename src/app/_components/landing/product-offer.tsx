import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Bot,
  Building2,
  Check,
  Stethoscope,
  UserRound,
} from "lucide-react";
import { LEGAL_ENTITY } from "~/lib/legal/company";
import { Button } from "~/components/ui/button";
import { BeamBorder } from "~/components/liquid-metal/beam-border";
import { MetalFxBoundary } from "~/components/liquid-metal/metal-fx-boundary";

function proposalHref(subject: string) {
  const body =
    "Hola, quiero conocer una propuesta para mi consultorio o clínica.\n\nNombre de la clínica:\nNúmero de profesionales:\nModalidad de interés:\nTeléfono de contacto:\n";
  return `mailto:${LEGAL_ENTITY.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function AutomationSection() {
  return (
    <section
      id="automatizacion"
      aria-labelledby="automation-title"
      className="landing-flow-section border-border/70 relative isolate scroll-mt-24 overflow-hidden border-y px-5 py-24 sm:px-6 sm:py-36"
    >
      <div
        className="landing-ambient landing-ambient-soft"
        aria-hidden="true"
      />
      <div className="relative z-10 mx-auto max-w-6xl">
        <div className="grid gap-8 md:grid-cols-[0.9fr_1.1fr] md:items-end">
          <div className="max-w-3xl" data-reveal>
            <p className="text-muted-foreground text-sm">
              Avisos con contexto para doctor y paciente
            </p>
            <h2
              id="automation-title"
              className="mt-4 text-4xl leading-[1.04] font-semibold tracking-[-0.065em] text-balance sm:text-6xl"
            >
              La información importa cuando llega a tiempo.
            </h2>
          </div>
          <p
            data-reveal
            className="text-muted-foreground max-w-xl leading-7 md:justify-self-end"
          >
            Docallia reúne la operación del consultorio y ayuda a que citas,
            cambios y seguimientos lleguen a la persona indicada. El doctor
            conserva el contexto en su espacio; el paciente recibe los avisos
            que correspondan a su cita y preferencias.
          </p>
        </div>

        <div
          data-reveal-group
          className="mt-14 grid gap-10 md:mt-20 md:grid-cols-2 md:gap-14"
        >
          <article data-reveal-item className="border-border/80 border-t pt-6">
            <div className="flex items-center justify-between gap-4">
              <Bell
                className="text-muted-foreground size-5"
                aria-hidden="true"
              />
              <span className="text-muted-foreground text-xs">
                Notificaciones para el consultorio
              </span>
            </div>
            <h3 className="mt-8 text-2xl font-semibold tracking-[-0.045em] sm:text-3xl">
              Del aviso a una acción clara.
            </h3>
            <p className="text-muted-foreground mt-3 leading-7">
              El doctor puede revisar avisos internos de citas y seguimientos.
              Al habilitar mensajería, Docallia también puede programar
              recordatorios para pacientes con su consentimiento.
            </p>
            <div className="border-border/70 mt-7 border-y py-4">
              <div className="flex items-start gap-3">
                <Bell
                  className="text-muted-foreground mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-muted-foreground text-[11px]">
                    Para el doctor
                  </p>
                  <p className="mt-1 text-sm font-medium">
                    Cita y seguimiento en tu agenda
                  </p>
                  <p className="text-muted-foreground mt-1 text-xs">
                    Revisa el contexto desde Docallia.
                  </p>
                </div>
              </div>
              <div className="border-border/70 mt-4 flex items-start gap-3 border-t pt-4">
                <UserRound
                  className="text-muted-foreground mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-muted-foreground text-[11px]">
                    Para el paciente
                  </p>
                  <p className="mt-1 text-sm font-medium">
                    Recordatorio de cita
                  </p>
                  <p className="text-muted-foreground mt-1 text-xs">
                    Fecha, hora y consultorio.
                  </p>
                </div>
              </div>
            </div>
            <p className="text-muted-foreground mt-4 text-xs leading-6">
              Los mensajes externos requieren canal y plantilla aprobados, así
              como consentimiento. Los avisos internos aparecen en Docallia.
            </p>
          </article>

          <article data-reveal-item className="border-border/80 border-t pt-6">
            <div className="flex items-center justify-between gap-4">
              <Bot
                className="text-muted-foreground size-5"
                aria-hidden="true"
              />
              <span className="text-muted-foreground text-xs">
                Paquete Agentic IA
              </span>
            </div>
            <h3 className="mt-8 text-2xl font-semibold tracking-[-0.045em] sm:text-3xl">
              Una IA que sigue las reglas de tu consultorio.
            </h3>
            <p className="text-muted-foreground mt-3 leading-7">
              Agentic IA puede consultar servicios y horarios disponibles y
              preparar enlaces de reserva según la configuración del canal. El
              doctor conserva el control de la atención y de sus decisiones.
            </p>
            <ul className="mt-7 space-y-3 text-sm">
              {[
                "Consulta servicios y disponibilidad.",
                "Prepara enlaces para iniciar una reserva.",
                "Opera dentro de las herramientas y reglas configuradas.",
              ].map((item) => (
                <li key={item} className="flex gap-3">
                  <Check
                    className="text-muted-foreground mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground mt-5 text-xs leading-6">
              La IA de agenda no sustituye el criterio clínico. Telefonía,
              canales y consumo externo pueden requerir configuración y cargos
              independientes.
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}

const offers = [
  {
    name: "Básico",
    icon: Stethoscope,
    audience: "Para tu práctica independiente",
    description:
      "Organiza tu día, documenta cada consulta y conserva a la mano el siguiente paso.",
    price: "800",
    scope: "1 doctor · 1 consultorio",
    features: [
      "Perfil público, servicios y agenda para reservas.",
      "Expediente y notas clínicas.",
      "Recetas, documentos y mediciones.",
      "Tareas de seguimiento.",
      "Hasta $150 MXN/mes en mensajería incluida.",
    ],
    href: "/register?plan=PRO",
    action: "Elegir Básico",
  },
  {
    name: "Agentic IA",
    icon: Bot,
    audience: "Para sumar asistencia inteligente",
    description:
      "La base clínica de Docallia con el paquete Agentic IA para ampliar el flujo de agenda.",
    price: "1,200",
    scope: "1 doctor · 1 consultorio",
    features: [
      "Todo lo incluido en Básico.",
      "Paquete Agentic IA.",
      "Flujo de agenda preparado para automatización.",
      "Hasta $150 MXN/mes en mensajería incluida.",
      "Canales y consumo externo según configuración.",
    ],
    href: "/register?plan=AGENTIC",
    action: "Elegir Agentic IA",
  },
  {
    name: "Enterprise",
    icon: Building2,
    audience: "Para clínicas y equipos",
    description:
      "Coordina profesionales, consultorios y permisos desde un espacio de trabajo compartido.",
    price: "2,500",
    scope: "3 doctores incluidos · consultorios según tu operación",
    features: [
      "Agenda de equipo, perfiles y ubicaciones.",
      "Permisos para miembros del espacio.",
      "Administración de profesionales.",
      "$400 MXN/mes por doctor adicional.",
    ],
    href: "/register?plan=ENTERPRISE",
    action: "Crear espacio Enterprise",
  },
] as const;

export function LicensingSection() {
  return (
    <section
      id="planes"
      aria-labelledby="plans-title"
      className="relative scroll-mt-24 px-5 py-24 sm:px-6 sm:py-36"
    >
      <div
        className="landing-ambient landing-ambient-right"
        aria-hidden="true"
      />
      <div className="relative z-10 mx-auto max-w-6xl">
        <div
          className="mb-12 grid gap-5 md:mb-16 md:grid-cols-[1fr_0.7fr] md:items-end"
          data-reveal
        >
          <div className="max-w-3xl">
            <p className="text-muted-foreground text-sm">
              Precios claros. Espacio para crecer.
            </p>
            <h2
              id="plans-title"
              className="mt-4 text-4xl leading-[1.04] font-semibold tracking-[-0.065em] text-balance sm:text-6xl"
            >
              Una práctica más conectada, a tu ritmo.
            </h2>
          </div>
          <p className="text-muted-foreground max-w-md leading-7 md:justify-self-end">
            Elige el plan que ordena tu operación hoy y deja espacio para crecer
            con más profesionales, pacientes y oportunidades de descubrimiento.
          </p>
        </div>

        <div
          data-reveal-group
          className="landing-plan-grid grid gap-4 lg:grid-cols-3 lg:gap-5"
        >
          {offers.map(
            (
              {
                name,
                icon: Icon,
                audience,
                description,
                price,
                scope,
                features,
                href,
                action,
              },
              index,
            ) => (
              <BeamBorder
                key={name}
                data-reveal-item
                size="md"
                colorVariant="mono"
                strength={0.78}
                duration={4.4}
                className="landing-plan-beam border-border/80 rounded-3xl border"
              >
                <article className="landing-plan-card flex h-full flex-col p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-muted-foreground flex items-center gap-2 text-[11px]">
                      <Icon className="size-4" aria-hidden="true" />
                      {audience}
                    </span>
                    <span className="text-muted-foreground/70 text-[10px] tabular-nums">
                      0{index + 1}
                    </span>
                  </div>
                  <h3 className="mt-7 text-2xl font-semibold tracking-[-0.05em]">
                    {name}
                  </h3>
                  <p className="text-muted-foreground mt-2 min-h-12 text-sm leading-6">
                    {description}
                  </p>
                  <div className="mt-6 flex items-baseline gap-2">
                    <p className="text-5xl leading-none font-semibold tracking-[-0.075em] tabular-nums">
                      ${price}
                    </p>
                    <span className="text-muted-foreground text-xs">
                      MXN / mes
                    </span>
                  </div>
                  <p className="text-muted-foreground mt-3 text-xs leading-5">
                    {scope}
                  </p>
                  <div className="border-border/70 my-5 border-t" />
                  <ul className="text-muted-foreground flex-1 space-y-3 text-xs leading-5">
                    {features.map((feature) => (
                      <li key={feature} className="flex gap-2.5">
                        <Check
                          className="text-foreground/65 mt-0.5 size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <MetalFxBoundary
                    preset="chromatic"
                    className="landing-plan-metal-wrap mt-7 w-full"
                  >
                    <Link
                      href={href}
                      data-slot="button"
                      className="landing-plan-cta group relative inline-flex h-11 min-h-0 w-full items-center justify-center rounded-full px-12 py-0 text-center text-sm font-medium transition-[background-color,border-color,color,opacity,transform,box-shadow] duration-150"
                    >
                      {action}
                      <ArrowRight
                        className="absolute right-4 size-4 transition-transform duration-200 group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </Link>
                  </MetalFxBoundary>
                </article>
              </BeamBorder>
            ),
          )}
        </div>

        <p className="text-muted-foreground mt-5 text-xs leading-6">
          Elige tu plan y continúa con la configuración de tu cuenta. Las
          suscripciones se procesan con Stripe.
        </p>

        <div
          data-reveal
          className="border-border/70 mt-10 grid gap-5 border-t pt-6 sm:grid-cols-[1fr_auto] sm:items-center"
        >
          <p className="text-muted-foreground max-w-3xl text-sm leading-7">
            <strong className="text-foreground font-medium">
              ¿Necesitas una instalación privada?
            </strong>{" "}
            La identidad de tu clínica, la infraestructura dedicada y el alcance
            de implementación se cotizan como proyecto.
          </p>
          <Button
            asChild
            variant="ghost"
            className="group min-h-11 justify-self-start rounded-full px-4 sm:justify-self-end"
          >
            <Link
              href={proposalHref(
                "Propuesta Docallia Enterprise Privado / On-premise",
              )}
            >
              Hablar de Enterprise Privado
              <ArrowRight
                className="size-4 transition-transform duration-200 group-hover:translate-x-1"
                aria-hidden="true"
              />
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

const faqs = [
  [
    "¿Puedo empezar solo y después sumar a mi equipo?",
    "Sí. Básico y Agentic IA están pensados para un doctor y un consultorio. Cuando crezca tu equipo, Enterprise incluye tres doctores y permite sumar más por $400 MXN al mes cada uno.",
  ],
  [
    "¿El precio incluye mensajes y llamadas ilimitados?",
    "No. El precio cubre la suscripción mensual del plan. WhatsApp, telefonía y servicios externos de IA dependen de su activación, configuración y consumo.",
  ],
  [
    "¿Qué recibirán mis pacientes?",
    "Pueden consultar sus citas y la información compartida disponible. Estamos desarrollando el portal por invitación para reunir recetas, documentos y estudios en un espacio de atención por doctor. No se publica todo el expediente automáticamente.",
  ],
  [
    "¿Puedo tener el sistema con la marca de mi clínica?",
    "Enterprise Privado contempla adaptar la identidad del sistema y desplegar una instancia exclusiva. El sitio web y el dominio comercial se tratan por separado. La propuesta se define según tus requisitos.",
  ],
  [
    "¿On-premise significa que todo funciona sin internet?",
    "No necesariamente. La agenda y los datos pueden operar en la infraestructura acordada, pero WhatsApp, correo, llamadas e IA externa requieren conectividad y configuración. El alcance sin conexión se evalúa en el proyecto.",
  ],
  [
    "¿La licencia privada incluye cualquier personalización?",
    "No. La implementación, la licencia, el mantenimiento y los desarrollos adicionales tienen alcances separados. Las integraciones y los niveles de soporte se especifican en la propuesta.",
  ],
] as const;

export function ProductFaq() {
  return (
    <section
      aria-labelledby="faq-title"
      className="border-border/70 border-t px-5 py-24 sm:px-6 sm:py-32"
    >
      <div className="mx-auto max-w-3xl">
        <h2
          id="faq-title"
          data-reveal
          className="mb-10 text-4xl font-semibold tracking-[-0.065em] sm:text-5xl"
        >
          Preguntas frecuentes.
        </h2>
        <div className="divide-border/80 divide-y">
          {faqs.map(([question, answer]) => (
            <details key={question} className="group py-2">
              <summary className="focus-visible:outline-ring min-h-12 cursor-pointer rounded-lg py-4 pr-4 text-base font-medium focus-visible:outline-2">
                {question}
              </summary>
              <p className="text-muted-foreground max-w-2xl pb-5 text-sm leading-7">
                {answer}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
