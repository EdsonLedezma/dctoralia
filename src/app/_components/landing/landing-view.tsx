import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  CalendarDays,
  ClipboardList,
  FileHeart,
  LogIn,
  Search,
  Users,
} from "lucide-react";

import {
  AutomationSection,
  LicensingSection,
  ProductFaq,
} from "./product-offer";
import { ProductPreview } from "./product-preview";
import { DopilotBrand } from "~/components/brand/dopilot-brand";
import { Button } from "~/components/ui/button";
import { LandingReveal } from "~/components/marketing/landing-reveal";
import { AppearanceMenu } from "~/components/shared/appearance-menu";

const capabilities = [
  {
    icon: CalendarDays,
    number: "01",
    name: "Agenda",
    title: "La agenda, lista para el día.",
    description:
      "Citas, horarios y disponibilidad comparten una sola vista para que el equipo sepa qué ocurre en el consultorio.",
    note: "Día o semana · servicios · espacios disponibles",
  },
  {
    icon: FileHeart,
    number: "02",
    name: "Expediente",
    title: "El contexto de cada consulta, a la mano.",
    description:
      "Notas, recetas, documentos y mediciones organizados en el expediente para preparar y continuar la atención.",
    note: "Notas · recetas · documentos · resultados",
  },
  {
    icon: ClipboardList,
    number: "03",
    name: "Seguimiento",
    title: "El siguiente paso queda claro.",
    description:
      "Registra tareas con responsable y fecha, y revisa los seguimientos pendientes desde el espacio del doctor.",
    note: "Pendientes por paciente · fechas y estado",
  },
  {
    icon: Users,
    number: "04",
    name: "Visibilidad",
    title: "Más oportunidades para que te encuentren.",
    description:
      "Administra equipo, ubicaciones y servicios. Al publicar tu perfil, los pacientes pueden descubrir tu práctica y solicitar cita en el directorio de Docallia. La presencia de Docallia en buscadores y campañas podrá acercar más personas al directorio.",
    note: "Perfil público · directorio · descubrimiento",
  },
];

export function LandingView() {
  return (
    <div className="bg-background text-foreground min-h-dvh overflow-clip">
      <header className="border-border/70 bg-background/75 supports-[backdrop-filter]:bg-background/65 sticky top-0 z-30 border-b pt-[env(safe-area-inset-top,0px)] backdrop-blur-2xl">
        <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:min-h-16 sm:px-6">
          <Link
            href="/"
            className="flex min-h-11 items-center"
            aria-label="Docallia, inicio"
          >
            <DopilotBrand />
          </Link>
          <nav
            className="flex items-center gap-1.5 sm:gap-2"
            aria-label="Navegación principal"
          >
            <Link
              href="/doctores"
              className="text-muted-foreground hover:text-foreground focus-visible:outline-ring inline-flex min-h-11 items-center rounded-xl px-2 text-sm focus-visible:outline-2 sm:px-3"
            >
              Doctores
            </Link>
            <Link
              href="#producto"
              className="text-muted-foreground hover:text-foreground focus-visible:outline-ring hidden min-h-11 items-center rounded-xl px-3 text-sm focus-visible:outline-2 md:inline-flex"
            >
              Producto
            </Link>
            <Link
              href="#planes"
              className="text-muted-foreground hover:text-foreground focus-visible:outline-ring hidden min-h-11 items-center rounded-xl px-3 text-sm focus-visible:outline-2 lg:inline-flex"
            >
              Planes
            </Link>
            <Link
              href="/login"
              aria-label="Iniciar sesión"
              className="text-muted-foreground hover:text-foreground inline-flex size-11 items-center justify-center rounded-full px-0 text-sm font-medium transition-colors sm:h-8 sm:w-auto sm:px-3"
            >
              <LogIn className="size-4 sm:hidden" />
              <span className="hidden sm:inline">Iniciar sesión</span>
            </Link>
            <Link
              href="/register"
              data-slot="button"
              data-backdrop="content"
              className="glass-bubble glass-floating hidden h-8 items-center justify-center rounded-full px-3 py-1.5 text-sm font-semibold transition-[background-color,border-color,color,opacity,transform,box-shadow] duration-150 sm:inline-flex"
            >
              Soy profesional
            </Link>
            <AppearanceMenu />
          </nav>
        </div>
      </header>

      <main>
        <LandingReveal>
          <section className="landing-hero relative isolate flex min-h-[calc(100svh-4rem)] flex-col justify-center overflow-hidden px-5 py-9 sm:px-6 sm:py-16 lg:min-h-[760px] lg:py-20">
            <div
              className="landing-ambient landing-ambient-hero"
              aria-hidden="true"
            />
            <div className="landing-hero-grid relative z-10 mx-auto grid w-full max-w-7xl items-center gap-10 lg:grid-cols-[0.92fr_1.08fr] lg:gap-12 xl:gap-16">
              <div className="max-w-2xl text-left">
                <p
                  data-reveal="hero"
                  className="landing-kicker mb-5 hidden items-center gap-2 text-xs font-medium tracking-[0.12em] uppercase sm:inline-flex sm:text-sm"
                >
                  <span className="landing-kicker-mark" aria-hidden="true" />
                  Agenda, información y seguimiento en sintonía
                </p>
                <h1
                  data-reveal="hero"
                  className="max-w-2xl text-[clamp(2.5rem,12vw,3.25rem)] leading-[0.98] font-semibold tracking-[-0.06em] text-balance sm:text-[clamp(3.25rem,6.1vw,5.75rem)] sm:leading-[0.94] sm:tracking-[-0.078em]"
                >
                  Toda tu práctica, conectada.{" "}
                  <span className="text-muted-foreground">
                    Más claridad en cada consulta.
                  </span>
                </h1>
                <p
                  data-reveal="hero"
                  className="text-muted-foreground mt-5 max-w-lg text-base leading-7 text-pretty sm:mt-7 sm:text-lg sm:leading-8 sm:text-balance"
                >
                  Agenda, expediente y seguimiento en un solo espacio. Las
                  notificaciones ayudan a mantener al equipo informado y a
                  acompañar al paciente con el siguiente paso.
                </p>
                <div
                  data-reveal="hero"
                  className="mt-7 flex flex-col gap-3 min-[420px]:flex-row sm:mt-8"
                >
                  <Button
                    asChild
                    size="lg"
                    className="group h-12 w-full px-6 text-base min-[420px]:w-auto sm:text-sm"
                  >
                    <Link href="/register">
                      Crear mi consultorio
                      <ArrowRight
                        className="size-4 transition-transform duration-200 group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </Link>
                  </Button>
                  <Link
                    href="/doctores"
                    className="border-input text-foreground hover:bg-accent active:bg-accent inline-flex h-12 items-center justify-center gap-2 rounded-full border px-6 text-sm font-medium transition-colors"
                  >
                    <Search className="size-4" aria-hidden="true" />
                    Buscar doctor
                  </Link>
                </div>
                <p
                  data-reveal="hero"
                  className="text-muted-foreground mt-3 text-xs leading-6"
                >
                  ¿Eres paciente? Agenda sin crear una cuenta.
                </p>
                <p
                  data-reveal="hero"
                  className="text-muted-foreground mt-2 text-xs leading-6 sm:mt-5"
                >
                  Planes desde{" "}
                  <strong className="text-foreground font-medium">
                    $800 MXN al mes
                  </strong>
                  <span className="mx-2" aria-hidden="true">
                    ·
                  </span>
                  <Link
                    className="hover:text-foreground inline-flex min-h-11 items-center underline underline-offset-4"
                    href="#planes"
                  >
                    Conoce los planes
                  </Link>
                </p>
                <div
                  data-reveal="hero"
                  className="text-muted-foreground mt-9 hidden items-center gap-5 text-[11px] sm:flex"
                >
                  <span className="flex items-center gap-2">
                    <CalendarDays className="size-3.5" aria-hidden="true" />{" "}
                    Agenda
                  </span>
                  <span aria-hidden="true">/</span>
                  <span className="flex items-center gap-2">
                    <FileHeart className="size-3.5" aria-hidden="true" />{" "}
                    Expediente
                  </span>
                  <span aria-hidden="true">/</span>
                  <span className="flex items-center gap-2">
                    <ClipboardList className="size-3.5" aria-hidden="true" />{" "}
                    Seguimiento
                  </span>
                </div>
              </div>
              <div data-reveal="hero" className="landing-preview-entry min-w-0">
                <ProductPreview />
              </div>
            </div>
            <a
              href="#producto"
              className="group text-muted-foreground hover:text-foreground relative z-10 mx-auto mt-10 inline-flex min-h-11 items-center gap-2 text-xs transition-colors"
            >
              Explora Docallia{" "}
              <ArrowDown className="size-3.5 transition-transform duration-200 group-hover:translate-y-1" />
            </a>
          </section>

          <section
            id="producto"
            aria-labelledby="features-title"
            className="relative scroll-mt-24 px-5 py-24 sm:px-6 sm:py-36"
          >
            <div
              className="landing-ambient landing-ambient-soft"
              aria-hidden="true"
            />
            <div className="relative z-10 mx-auto max-w-6xl">
              <div className="mb-14 grid gap-5 md:mb-20 md:grid-cols-[1fr_0.65fr] md:items-end">
                <div className="max-w-3xl">
                  <p data-reveal className="text-muted-foreground text-sm">
                    Todo el consultorio, conectado
                  </p>
                  <h2
                    data-reveal
                    id="features-title"
                    className="mt-4 text-4xl leading-[1.04] font-semibold tracking-[-0.065em] text-balance sm:text-6xl"
                  >
                    Lo importante de tu práctica, en su lugar.
                  </h2>
                </div>
                <p
                  data-reveal
                  className="text-muted-foreground max-w-md leading-7 md:justify-self-end"
                >
                  Agenda, expediente y seguimiento comparten contexto para que
                  el doctor pueda ver qué ocurrió y qué toca después.
                </p>
              </div>
              <div className="grid gap-x-12 md:grid-cols-2">
                {capabilities.map(
                  ({ icon: Icon, number, name, title, description, note }) => (
                    <article
                      key={number}
                      data-reveal
                      className="border-border/80 group border-t py-7 sm:py-9"
                    >
                      <div className="mb-8 flex items-center justify-between">
                        <p className="text-muted-foreground text-xs tabular-nums">
                          {number} <span className="px-2">/</span> {name}
                        </p>
                        <Icon
                          className="text-muted-foreground size-5 transition-transform duration-200 group-hover:-translate-y-0.5"
                          aria-hidden="true"
                        />
                      </div>
                      <h3 className="max-w-md text-2xl font-semibold tracking-[-0.045em] sm:text-3xl">
                        {title}
                      </h3>
                      <p className="text-muted-foreground mt-3 max-w-lg leading-7">
                        {description}
                      </p>
                      <p className="text-muted-foreground mt-2 text-xs leading-6 sm:mt-5">
                        {note}
                      </p>
                    </article>
                  ),
                )}
              </div>
            </div>
          </section>

          <AutomationSection />
          <LicensingSection />
          <ProductFaq />

          <section className="landing-endcap border-border/70 relative isolate overflow-hidden border-t px-5 py-24 text-center sm:px-6 sm:py-36">
            <div
              className="landing-ambient landing-ambient-hero"
              aria-hidden="true"
            />
            <div className="relative mx-auto max-w-3xl">
              <p data-reveal className="text-muted-foreground text-sm">
                Una práctica más ordenada empieza aquí.
              </p>
              <h2
                data-reveal
                className="mt-4 text-4xl leading-[1.04] font-semibold tracking-[-0.065em] text-balance sm:text-6xl"
              >
                Haz espacio para una práctica más clara y visible.
              </h2>
              <p
                data-reveal
                className="text-muted-foreground mx-auto mt-5 max-w-xl leading-7"
              >
                Centraliza la información de tu consultorio, acompaña a tus
                pacientes con avisos y presenta tus servicios para que puedan
                encontrarte.
              </p>
              <div
                data-reveal
                className="mt-8 flex flex-col justify-center gap-3 sm:flex-row"
              >
                <Button
                  asChild
                  size="lg"
                  className="group h-12 px-6 text-base sm:text-sm"
                >
                  <Link href="/register">
                    Crear mi consultorio
                    <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
                  </Link>
                </Button>
                <Link
                  href="#planes"
                  className="text-foreground hover:bg-accent inline-flex h-12 items-center justify-center rounded-full px-7 text-sm font-medium transition-colors"
                >
                  Ver opciones para mi clínica
                </Link>
              </div>
            </div>
          </section>
        </LandingReveal>
      </main>

      <footer className="border-border/70 bg-background border-t px-5 py-7 sm:px-6">
        <div className="text-muted-foreground mx-auto flex max-w-6xl flex-col gap-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <span>© 2026 Docallia</span>
          <div className="flex flex-wrap gap-x-5 text-sm sm:text-xs [&>a]:inline-flex [&>a]:min-h-11 [&>a]:items-center">
            <Link className="hover:text-foreground" href="/doctores">
              Buscar doctor
            </Link>
            <Link className="hover:text-foreground" href="#producto">
              Agenda
            </Link>
            <Link className="hover:text-foreground" href="#producto">
              Expedientes
            </Link>
            <Link className="hover:text-foreground" href="#automatizacion">
              Automatización
            </Link>
          </div>
          <Link
            href="/login"
            className="hover:text-foreground inline-flex min-h-11 items-center"
          >
            Iniciar sesión
          </Link>
        </div>
      </footer>
    </div>
  );
}
