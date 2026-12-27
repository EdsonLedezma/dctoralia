import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock3,
  UserRound,
} from "lucide-react";

const steps = ["Consulta", "Fecha y hora", "Confirmar"];

export function ProductPreview() {
  return (
    <div
      aria-label="Proceso de reserva de Docallia: elegir consulta, seleccionar una fecha y un horario disponible, compartir los datos y enviar la solicitud."
      role="img"
      className="landing-preview-stage"
    >
      <div className="landing-preview-window booking-preview">
        <div className="landing-preview-topbar">
          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="bg-foreground/15 size-2 rounded-full" />
            <span className="bg-foreground/10 size-2 rounded-full" />
            <span className="bg-foreground/10 size-2 rounded-full" />
          </div>
          <span className="text-muted-foreground text-[10px] tracking-[0.08em] uppercase">
            Agenda tu consulta
          </span>
          <CalendarDays className="text-muted-foreground size-4" />
        </div>

        <div className="booking-preview-body">
          <div className="booking-preview-progress" aria-hidden="true">
            {steps.map((step, index) => (
              <div
                className={`booking-preview-step booking-step-${index + 1}`}
                key={step}
              >
                <span className="booking-preview-step-dot">
                  {index === 2 ? <Check className="size-3" /> : `0${index + 1}`}
                </span>
                <span>{step}</span>
              </div>
            ))}
            <span className="booking-preview-progress-line" />
          </div>

          <div className="booking-preview-panel booking-panel-consultation">
            <p className="text-muted-foreground text-xs">Tu próxima consulta</p>
            <h2 className="mt-2 text-xl font-semibold tracking-[-0.05em] sm:text-2xl">
              ¿Qué consulta necesitas?
            </h2>
            <p className="text-muted-foreground mt-1 text-xs">
              El precio y la duración se muestran antes de reservar.
            </p>
            <div className="booking-preview-service">
              <span className="booking-preview-service-icon">
                <UserRound className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block text-xs font-medium">
                  Consulta general
                </strong>
                <span className="text-muted-foreground mt-1 block text-[10px]">
                  Atención en consultorio
                </span>
              </span>
              <Check className="size-4" />
            </div>
            <div className="booking-preview-next">
              <span>Continuar</span>
              <ArrowRight className="size-4" />
            </div>
          </div>

          <div
            className="booking-preview-panel booking-panel-slots"
            aria-hidden="true"
          >
            <p className="text-muted-foreground text-xs">
              Consulta general · Atención en consultorio
            </p>
            <h2 className="mt-2 text-xl font-semibold tracking-[-0.05em] sm:text-2xl">
              Elige fecha y hora
            </h2>
            <div className="booking-preview-date">
              <CalendarDays className="size-4" />
              <span>Fecha seleccionada</span>
              <ArrowRight className="ml-auto size-3.5" />
            </div>
            <div className="booking-preview-slots">
              <span className="booking-preview-slot is-unavailable">
                <Clock3 className="size-3.5" />
                09:00
              </span>
              <span className="booking-preview-slot is-selected">
                <Clock3 className="size-3.5" />
                10:30
              </span>
              <span className="booking-preview-slot">
                <Clock3 className="size-3.5" />
                12:00
              </span>
            </div>
            <p className="text-muted-foreground mt-3 text-[10px]">
              Los horarios ocupados aparecen deshabilitados.
            </p>
            <div className="booking-preview-next">
              <span>Continuar</span>
              <ArrowRight className="size-4" />
            </div>
          </div>

          <div
            className="booking-preview-panel booking-panel-details"
            aria-hidden="true"
          >
            <p className="text-muted-foreground text-xs">
              Consulta general · 10:30
            </p>
            <h2 className="mt-2 text-xl font-semibold tracking-[-0.05em] sm:text-2xl">
              Prepara tu consulta
            </h2>
            <div className="booking-preview-summary">
              Consulta general <span>Horario · 10:30</span>
            </div>
            <div className="booking-preview-fields">
              <span>Tu nombre</span>
              <span>Teléfono con lada</span>
            </div>
            <div className="booking-preview-next">
              <span>Solicitar cita</span>
              <ArrowRight className="size-4" />
            </div>
          </div>

          <div
            className="booking-preview-panel booking-panel-confirmed"
            aria-hidden="true"
          >
            <span className="booking-preview-confirm-icon">
              <Check className="size-5" />
            </span>
            <h2 className="mt-3 text-xl font-semibold tracking-[-0.05em]">
              Solicitud enviada
            </h2>
            <p className="text-muted-foreground mt-1 text-xs">
              El consultorio recibió tu solicitud.
            </p>
            <div className="booking-preview-summary booking-confirm-summary">
              Consulta general <span>Horario · 10:30</span>
            </div>
          </div>
        </div>

        <div className="landing-preview-caption">
          <span className="landing-preview-caption-dot" />
          De elegir una consulta a enviar la solicitud al consultorio
        </div>
      </div>
    </div>
  );
}
