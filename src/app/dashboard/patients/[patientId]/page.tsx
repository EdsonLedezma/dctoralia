"use client";

import {
  use,
  useEffect,
  useRef,
  Suspense,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { uploadPresigned } from "@vercel/blob/client";
import { toast } from "sonner";
import {
  Activity,
  ArrowLeft,
  CalendarClock,
  Check,
  Download,
  FilePlus2,
  FolderPlus,
  Paperclip,
  PencilLine,
  Pill,
} from "lucide-react";

import DashboardWrapper from "~/components/auth/DashboardWrapper";
import { ClinicalHistoryPanel } from "~/components/clinical/clinical-history-panel";
import { ConsentPanel } from "~/components/clinical/consent-panel";
import {
  DiagnosisPicker,
  NoteTools,
  type EncounterDiagnosisSelection,
} from "~/components/clinical/encounter-note-tools";
import { ObservationPanel } from "~/components/clinical/observation-panel";
import {
  clinicalObservationCatalog,
  type ClinicalObservationCode,
} from "~/lib/clinical-observations";
import { ProductShell } from "~/components/shell/product-shell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Skeleton } from "~/components/ui/skeleton";
import { Textarea } from "~/components/ui/textarea";
import { api, type RouterOutputs } from "~/trpc/react";
import { BeamOverlay } from "~/components/liquid-metal/beam-border";

type Props = { params: Promise<{ patientId: string }> };
type ClinicalTimeline = NonNullable<
  RouterOutputs["clinical"]["patientTimeline"]["result"]
>;
type OutcomePoint = ClinicalTimeline["outcomeAssessments"][number];

const followUpTypes = [
  { value: "FOLLOW_UP_APPOINTMENT", label: "Agendar consulta de seguimiento" },
  { value: "REVIEW_RESULT", label: "Revisar resultado" },
  { value: "PATIENT_CHECK_IN", label: "Contactar paciente" },
  { value: "ADMINISTRATIVE", label: "Gestión administrativa" },
  { value: "OTHER", label: "Otro" },
] as const;
type FollowUpTaskType = (typeof followUpTypes)[number]["value"];

const followUpPriorities = [
  { value: "LOW", label: "Baja" },
  { value: "NORMAL", label: "Normal" },
  { value: "HIGH", label: "Alta" },
  { value: "URGENT", label: "Urgente" },
] as const;
type FollowUpTaskPriority = (typeof followUpPriorities)[number]["value"];

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("es-MX", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatAppointmentDate(value: Date) {
  return new Intl.DateTimeFormat("es-MX", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(value));
}

function followUpTaskTypeLabel(type: string) {
  return followUpTypes.find((item) => item.value === type)?.label ?? "Otro";
}

function followUpPriorityLabel(priority: string) {
  return (
    followUpPriorities.find((item) => item.value === priority)?.label ??
    "Normal"
  );
}

function followUpPriorityClass(priority: string) {
  if (priority === "URGENT")
    return "border-foreground/35 bg-secondary text-foreground";
  if (priority === "HIGH")
    return "border-foreground/25 bg-muted text-foreground";
  return "border-border bg-card text-muted-foreground";
}

function ClinicalPatientView({ params }: Props) {
  const { patientId } = use(params);
  const appointmentIntent = useSearchParams().get("appointmentId") ?? "";
  const openedIntent = useRef("");
  const [openingError, setOpeningError] = useState("");
  const [consultationFinalized, setConsultationFinalized] = useState(false);
  const utils = api.useUtils();
  const timeline = api.clinical.patientTimeline.useQuery({ patientId });
  const membersQuery = api.workspace.members.list.useQuery();
  const [episodeId, setEpisodeId] = useState("");
  const [episodeTitle, setEpisodeTitle] = useState("");
  const [encounterId, setEncounterId] = useState("");
  const [signingEncounterId, setSigningEncounterId] = useState("");
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [subjective, setSubjective] = useState("");
  const [objective, setObjective] = useState("");
  const [assessment, setAssessment] = useState("");
  const [diagnoses, setDiagnoses] = useState<EncounterDiagnosisSelection[]>([]);
  const [plan, setPlan] = useState("");
  const [patientSummary, setPatientSummary] = useState("");
  const [prescriptionEncounterId, setPrescriptionEncounterId] = useState("");
  const [medicationName, setMedicationName] = useState("");
  const [medicationDose, setMedicationDose] = useState("");
  const [medicationRoute, setMedicationRoute] = useState("");
  const [medicationFrequency, setMedicationFrequency] = useState("");
  const [medicationDuration, setMedicationDuration] = useState("");
  const [prescriptionInstructions, setPrescriptionInstructions] = useState("");
  const [voidingPrescriptionId, setVoidingPrescriptionId] = useState("");
  const [voidReason, setVoidReason] = useState("");
  const [amendingEncounterId, setAmendingEncounterId] = useState("");
  const [amendmentReason, setAmendmentReason] = useState("");
  const [amendmentAssessment, setAmendmentAssessment] = useState("");
  const [amendmentPlan, setAmendmentPlan] = useState("");
  const [amendmentPatientSummary, setAmendmentPatientSummary] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDetails, setTaskDetails] = useState("");
  const [taskDueAt, setTaskDueAt] = useState("");
  const [taskType, setTaskType] = useState<FollowUpTaskType>(
    "FOLLOW_UP_APPOINTMENT",
  );
  const [taskPriority, setTaskPriority] =
    useState<FollowUpTaskPriority>("NORMAL");
  const [taskAssigneeId, setTaskAssigneeId] = useState("");
  const [instrumentCode, setInstrumentCode] = useState("");
  const [instrumentVersion, setInstrumentVersion] = useState("");
  const [score, setScore] = useState("");
  const [scoreMin, setScoreMin] = useState("");
  const [scoreMax, setScoreMax] = useState("");
  const [fileCategory, setFileCategory] = useState("OTHER");
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [exportConfirmOpen, setExportConfirmOpen] = useState(false);
  const [exportingRecord, setExportingRecord] = useState(false);

  useEffect(() => {
    openedIntent.current = "";
    setEncounterId("");
    setEpisodeId("");
    setChiefComplaint("");
    setSubjective("");
    setObjective("");
    setAssessment("");
    setDiagnoses([]);
    setPlan("");
    setPatientSummary("");
    setSigningEncounterId("");
    setOpeningError("");
    setConsultationFinalized(false);
  }, [patientId]);
  useEffect(() => {
    const activeEpisode = timeline.data?.result?.episodes.find(
      (episode) => episode.status === "ACTIVE",
    );
    if (!episodeId && activeEpisode) {
      setEpisodeId(activeEpisode.id);
    }
  }, [episodeId, timeline.data?.result?.episodes]);

  const invalidateTimeline = async () => {
    await Promise.all([
      utils.clinical.patientTimeline.invalidate({ patientId }),
      utils.clinical.operationalAnalytics.invalidate(),
      utils.clinical.listFollowUpTasks.invalidate(),
    ]);
  };

  const openEpisode = api.clinical.openEpisode.useMutation({
    onSuccess: async (response) => {
      if (response.error || !response.result) {
        toast.error(response.message);
        return;
      }
      setEpisodeId(response.result.id);
      setEpisodeTitle("");
      toast.success("Episodio de atención abierto");
      await invalidateTimeline();
    },
    onError: (error) => toast.error(error.message),
  });

  const openAppointment = api.clinical.openAppointmentEncounter.useMutation({
    onSuccess: async (response, input) => {
      if (openedIntent.current !== input.patientId + ":" + input.appointmentId)
        return;
      if (response.error || !response.result) {
        setOpeningError(response.message);
        return;
      }
      const encounter = response.result;
      setOpeningError("");
      setConsultationFinalized(encounter.status === "SIGNED");
      setEncounterId(encounter.status === "DRAFT" ? encounter.id : "");
      setChiefComplaint(encounter.chiefComplaint ?? "");
      setSubjective(encounter.subjective ?? "");
      setObjective(encounter.objective ?? "");
      setAssessment(encounter.assessment ?? "");
      setDiagnoses(encounter.diagnoses);
      setPlan(encounter.plan ?? "");
      setPatientSummary(encounter.patientSummary ?? "");
      if (encounter.episodeId) setEpisodeId(encounter.episodeId);
      await invalidateTimeline();
      window.requestAnimationFrame(() =>
        document
          .getElementById("encounter-form")
          ?.scrollIntoView({ block: "start" }),
      );
    },
    onError: (error) => setOpeningError(error.message),
  });
  const openAppointmentMutation = openAppointment.mutate;
  useEffect(() => {
    if (!appointmentIntent || !timeline.data?.result) return;
    const intent = patientId + ":" + appointmentIntent;
    if (openedIntent.current === intent) return;
    openedIntent.current = intent;
    openAppointmentMutation({ patientId, appointmentId: appointmentIntent });
  }, [
    patientId,
    appointmentIntent,
    timeline.data?.result,
    openAppointmentMutation,
  ]);
  const createEncounter = api.clinical.createEncounterDraft.useMutation();
  const updateEncounter = api.clinical.updateEncounterDraft.useMutation();
  const signEncounter = api.clinical.signEncounter.useMutation({
    onSuccess: async (response) => {
      if (response.error) {
        toast.error(response.message);
        return;
      }
      setEncounterId("");
      setChiefComplaint("");
      setSubjective("");
      setObjective("");
      setAssessment("");
      setDiagnoses([]);
      setPlan("");
      setPatientSummary("");
      setSigningEncounterId("");
      setConsultationFinalized(Boolean(appointmentIntent));
      toast.success("Consulta finalizada y firmada");
      await utils.appointments.listMine.invalidate();
      await invalidateTimeline();
    },
    onError: (error) => toast.error(error.message),
  });
  const amendEncounter = api.clinical.amendEncounter.useMutation({
    onSuccess: async (response) => {
      if (response.error) {
        toast.error(response.message);
        return;
      }
      setAmendingEncounterId("");
      setAmendmentReason("");
      setAmendmentAssessment("");
      setAmendmentPlan("");
      setAmendmentPatientSummary("");
      toast.success("Enmienda agregada al expediente");
      await invalidateTimeline();
    },
    onError: (error) => toast.error(error.message),
  });
  const issuePrescription = api.clinical.issuePrescription.useMutation({
    onSuccess: async (response) => {
      if (response.error) return toast.error(response.message);
      setPrescriptionEncounterId("");
      setMedicationName("");
      setMedicationDose("");
      setMedicationRoute("");
      setMedicationFrequency("");
      setMedicationDuration("");
      setPrescriptionInstructions("");
      toast.success("Receta emitida y visible para el paciente");
      await invalidateTimeline();
    },
    onError: (error) => toast.error(error.message),
  });
  const voidPrescription = api.clinical.voidPrescription.useMutation({
    onSuccess: async (response) => {
      if (response.error) return toast.error(response.message);
      setVoidingPrescriptionId("");
      setVoidReason("");
      toast.success("Receta anulada. El paciente verá el cambio.");
      await invalidateTimeline();
    },
    onError: (error) => toast.error(error.message),
  });
  const createTask = api.clinical.createFollowUpTask.useMutation({
    onSuccess: async (response) => {
      if (response.error) {
        toast.error(response.message);
        return;
      }
      setTaskTitle("");
      setTaskDetails("");
      setTaskDueAt("");
      setTaskType("FOLLOW_UP_APPOINTMENT");
      setTaskPriority("NORMAL");
      setTaskAssigneeId("");
      toast.success("Seguimiento agregado");
      await invalidateTimeline();
    },
    onError: (error) => toast.error(error.message),
  });
  const recordAssessment = api.clinical.recordOutcomeAssessment.useMutation({
    onSuccess: async (response) => {
      if (response.error) {
        toast.error(response.message);
        return;
      }
      setScore("");
      toast.success("Medición registrada");
      await invalidateTimeline();
    },
    onError: (error) => toast.error(error.message),
  });

  const submitEpisode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (episodeTitle.trim().length < 2) return;
    openEpisode.mutate({ patientId, title: episodeTitle.trim() });
  };

  const submitEncounter = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = {
      chiefComplaint: chiefComplaint.trim() || null,
      subjective: subjective.trim() || null,
      objective: objective.trim() || null,
      assessment: assessment.trim() || null,
      diagnoses,
      plan: plan.trim() || null,
      patientSummary: patientSummary.trim() || null,
    };
    try {
      const response = encounterId
        ? await updateEncounter.mutateAsync({ encounterId, ...values })
        : await createEncounter.mutateAsync({
            patientId,
            episodeId: episodeId || undefined,
            appointmentId: appointmentIntent || undefined,
            ...values,
          });
      if (response.error || !response.result) {
        toast.error(response.message);
        return;
      }
      setEncounterId(response.result.id);
      toast.success("Borrador guardado");
      await invalidateTimeline();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudo guardar",
      );
    }
  };

  const startEditingDraft = (encounter: {
    id: string;
    chiefComplaint: string | null;
    subjective: string | null;
    objective: string | null;
    assessment: string | null;
    diagnoses: EncounterDiagnosisSelection[];
    plan: string | null;
    patientSummary: string | null;
  }) => {
    setEncounterId(encounter.id);
    setChiefComplaint(encounter.chiefComplaint ?? "");
    setSubjective(encounter.subjective ?? "");
    setObjective(encounter.objective ?? "");
    setAssessment(encounter.assessment ?? "");
    setDiagnoses(encounter.diagnoses);
    setPlan(encounter.plan ?? "");
    setPatientSummary(encounter.patientSummary ?? "");
    document.getElementById("encounter-form")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  const submitTask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!episodeId || !taskTitle.trim()) {
      toast.error("Abre o selecciona un episodio y escribe el siguiente paso.");
      return;
    }
    createTask.mutate({
      patientId,
      episodeId,
      title: taskTitle.trim(),
      details: taskDetails.trim() || undefined,
      type: taskType,
      priority: taskPriority,
      assignedToUserId: taskAssigneeId || undefined,
      dueAt: taskDueAt ? new Date(taskDueAt) : undefined,
    });
  };

  const submitOutcome = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const numericScore = Number(score);
    if (!episodeId || !instrumentCode.trim() || !instrumentVersion.trim()) {
      toast.error(
        "Selecciona un episodio e indica el instrumento y su versión.",
      );
      return;
    }
    if (!Number.isFinite(numericScore)) {
      toast.error("Escribe una puntuación numérica válida.");
      return;
    }
    recordAssessment.mutate({
      episodeId,
      instrumentCode: instrumentCode.trim(),
      instrumentVersion: instrumentVersion.trim(),
      score: numericScore,
      scoreMin: scoreMin === "" ? undefined : Number(scoreMin),
      scoreMax: scoreMax === "" ? undefined : Number(scoreMax),
      responses: { score: numericScore },
      completedItemCount: 1,
      totalItemCount: 1,
    });
  };

  const uploadClinicalFile = async (file: File) => {
    if (!result) return;
    const allowedTypes = [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
    ];
    if (!allowedTypes.includes(file.type)) {
      toast.error("Adjunta un PDF, JPG, PNG o WebP.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error("El archivo debe pesar 15 MB o menos.");
      return;
    }

    setUploadingFile(true);
    setUploadProgress(0);
    try {
      await uploadPresigned(
        `clinical-files/${result.storageClinicId}/${patientId}/${crypto.randomUUID()}`,
        file,
        {
          access: "private",
          handleUploadUrl: "/api/clinical/files/upload",
          clientPayload: JSON.stringify({
            patientId,
            episodeId: episodeId || undefined,
            category: fileCategory,
            originalFilename: file.name,
          }),
          onUploadProgress: ({ percentage }) =>
            setUploadProgress(Math.round(percentage)),
        },
      );
      toast.success("Documento agregado al expediente");
      await invalidateTimeline();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo cargar el documento.",
      );
    } finally {
      setUploadingFile(false);
    }
  };

  const exportClinicalRecord = async () => {
    setExportingRecord(true);
    try {
      const response = await fetch(
        `/api/clinical/patients/${patientId}/export`,
        { method: "POST", credentials: "same-origin" },
      );
      if (!response.ok) {
        const errorBody = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          errorBody?.error ?? "No se pudo preparar el expediente.",
        );
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `expediente-clinico-${patientId}.pdf`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast.success("Expediente preparado para descargar");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo exportar el expediente.",
      );
    } finally {
      setExportingRecord(false);
    }
  };

  const result = timeline.data?.result;
  const teamDoctors = (membersQuery.data?.result ?? []).filter(
    (member) => member.user.role === "DOCTOR",
  );

  return (
    <DashboardWrapper allowedRoles={["DOCTOR"]}>
      <ProductShell role="DOCTOR">
        <main className="bg-background text-foreground min-h-[calc(100dvh-3.5rem)] px-4 py-8 sm:px-8">
          <div className="mx-auto max-w-6xl space-y-7">
            <Link
              href="/dashboard/patients"
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-2 text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Pacientes
            </Link>

            {timeline.isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-8 w-64" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-60 w-full" />
              </div>
            ) : timeline.error || timeline.data?.error || !result ? (
              <section className="material-card border-border bg-card relative rounded-2xl border p-8">
                <BeamOverlay radius={16} />
                <h1 className="text-foreground text-lg font-semibold">
                  No se pudo abrir la ficha clínica
                </h1>
                <p className="text-muted-foreground mt-2 text-sm">
                  Confirma que el paciente pertenece a tu seguimiento y vuelve a
                  intentarlo.
                </p>
              </section>
            ) : (
              <>
                <header className="border-border flex flex-col gap-3 border-b pb-6 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="text-muted-foreground mb-2 font-mono text-xs tracking-[0.08em] uppercase">
                      Expediente de seguimiento
                    </p>
                    <h1 className="text-foreground text-[26px] leading-8 font-semibold tracking-[-0.8px]">
                      {result.patient.user.name}
                    </h1>
                    <p className="text-muted-foreground mt-2 text-sm">
                      {result.patient.birthDate
                        ? `Nacimiento ${new Intl.DateTimeFormat("es-MX", { dateStyle: "long" }).format(new Date(result.patient.birthDate))}`
                        : "Fecha de nacimiento no registrada"}
                      {result.patient.gender
                        ? ` · ${result.patient.gender}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11 sm:min-h-9"
                      disabled={exportingRecord}
                      onClick={() => setExportConfirmOpen(true)}
                    >
                      <Download className="mr-1.5 h-3.5 w-3.5" />
                      {exportingRecord ? "Preparando…" : "Exportar expediente"}
                    </Button>
                    <span className="border-border bg-card text-muted-foreground rounded border px-2.5 py-1.5">
                      {
                        result.episodes.filter(
                          (episode) => episode.status === "ACTIVE",
                        ).length
                      }{" "}
                      episodios activos
                    </span>
                    <span className="border-border bg-card text-muted-foreground rounded border px-2.5 py-1.5">
                      {
                        result.followUpTasks.filter(
                          (task) =>
                            task.status === "OPEN" ||
                            task.status === "IN_PROGRESS",
                        ).length
                      }{" "}
                      seguimientos abiertos
                    </span>
                  </div>
                </header>
                <ClinicalHistoryPanel key={patientId} patientId={patientId} />
                <ConsentPanel
                  key={`consents-${patientId}`}
                  patientId={patientId}
                  encounters={result.encounters}
                  currentEncounterId={
                    result.encounters.some(({ id }) => id === encounterId)
                      ? encounterId
                      : undefined
                  }
                />

                <section className="material-card border-border bg-card relative rounded-2xl border">
                  <BeamOverlay radius={16} />
                  <div className="border-border flex flex-col gap-3 border-b px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Paperclip className="text-muted-foreground h-4 w-4" />
                        <h2 className="text-foreground text-sm font-semibold">
                          Documentos del expediente
                        </h2>
                      </div>
                      <p className="text-muted-foreground mt-1 text-xs">
                        Archivos privados visibles sólo para el equipo clínico
                        autorizado.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Categoría del documento"
                        value={fileCategory}
                        onChange={(event) =>
                          setFileCategory(event.target.value)
                        }
                        className="border-border bg-card text-foreground h-9 rounded-md border px-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/20"
                      >
                        <option value="OTHER">Otro documento</option>
                        <option value="LAB_RESULT">
                          Resultado de laboratorio
                        </option>
                        <option value="IMAGING">Imagen médica</option>
                        <option value="PRESCRIPTION">Receta</option>
                        <option value="REFERRAL">Referencia</option>
                        <option value="CONSENT">Consentimiento</option>
                      </select>
                      <label className="glass-bubble inline-flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium transition-opacity has-[:disabled]:cursor-wait has-[:disabled]:opacity-60">
                        <input
                          type="file"
                          accept="application/pdf,image/jpeg,image/png,image/webp"
                          className="sr-only"
                          disabled={uploadingFile}
                          onChange={(event) => {
                            const file = event.currentTarget.files?.[0];
                            event.currentTarget.value = "";
                            if (file) void uploadClinicalFile(file);
                          }}
                        />
                        {uploadingFile
                          ? `${uploadProgress}%`
                          : "Adjuntar archivo"}
                      </label>
                    </div>
                  </div>
                  {result.clinicalFiles.length ? (
                    <ul className="divide-y divide-[#f0f0f0] px-5">
                      {result.clinicalFiles.map((file) => (
                        <li
                          key={file.id}
                          className="flex items-center justify-between gap-4 py-3"
                        >
                          <div className="min-w-0">
                            <p className="text-card-foreground truncate text-sm font-medium">
                              {file.originalFilename}
                            </p>
                            <p className="text-muted-foreground mt-1 text-xs">
                              {clinicalFileCategoryLabel(file.category)}
                              {" · "}
                              {new Intl.DateTimeFormat("es-MX", {
                                dateStyle: "medium",
                                timeStyle: "short",
                              }).format(new Date(file.createdAt))}
                              {` · ${(file.sizeBytes / 1024 / 1024).toFixed(1)} MB · ${file.uploadedBy.name}`}
                            </p>
                          </div>
                          <a
                            href={`/api/clinical/files/${file.id}`}
                            className="border-border text-muted-foreground hover:bg-background hover:text-foreground inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors"
                          >
                            <Download className="h-3.5 w-3.5" /> Descargar
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground px-5 py-6 text-sm">
                      Todavía no hay documentos adjuntos.
                    </p>
                  )}
                </section>

                <section className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.7fr)]">
                  <div className="space-y-6">
                    <section className="material-card border-border bg-card relative rounded-2xl border">
                      <BeamOverlay radius={16} />
                      <div className="border-border border-b px-5 py-4">
                        <div className="flex items-center gap-2">
                          <FolderPlus className="text-muted-foreground h-4 w-4" />
                          <h2 className="text-foreground text-sm font-semibold">
                            Episodios de atención
                          </h2>
                        </div>
                      </div>
                      <div className="space-y-4 p-5">
                        {result.episodes.some(
                          (episode) => episode.status === "ACTIVE",
                        ) && (
                          <label className="block max-w-lg">
                            <span className="text-muted-foreground mb-1.5 block text-xs">
                              Episodio activo
                            </span>
                            <select
                              value={episodeId}
                              onChange={(event) =>
                                setEpisodeId(event.target.value)
                              }
                              className="border-border bg-card text-foreground h-9 w-full rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/20"
                            >
                              {result.episodes
                                .filter(
                                  (episode) => episode.status === "ACTIVE",
                                )
                                .map((episode) => (
                                  <option key={episode.id} value={episode.id}>
                                    {episode.title} · Activo
                                  </option>
                                ))}
                            </select>
                          </label>
                        )}
                        <form
                          onSubmit={submitEpisode}
                          className="flex flex-col gap-2 sm:flex-row"
                        >
                          <Input
                            value={episodeTitle}
                            onChange={(event) =>
                              setEpisodeTitle(event.target.value)
                            }
                            placeholder="Ej. Seguimiento de tratamiento"
                            aria-label="Nombre del episodio"
                            className="h-9 max-w-lg"
                            maxLength={160}
                          />
                          <Button
                            type="submit"
                            variant="outline"
                            className="h-9"
                            disabled={
                              openEpisode.isPending ||
                              episodeTitle.trim().length < 2
                            }
                          >
                            <FolderPlus className="mr-1.5 h-4 w-4" />
                            Abrir episodio
                          </Button>
                        </form>
                      </div>
                    </section>

                    <section
                      id="encounter-form"
                      className="material-card border-border bg-card relative scroll-mt-8 rounded-2xl border"
                    >
                      <BeamOverlay radius={16} />
                      <div className="border-border border-b px-5 py-4">
                        <div className="flex items-center gap-2">
                          <FilePlus2 className="text-muted-foreground h-4 w-4" />
                          <h2 className="text-foreground text-sm font-semibold">
                            {consultationFinalized
                              ? "Consulta finalizada"
                              : encounterId
                                ? "Editar borrador clínico"
                                : "Registrar consulta"}
                          </h2>
                        </div>
                        <p className="text-muted-foreground mt-1 text-xs">
                          El borrador sólo queda firmado cuando confirmas la
                          acción.
                        </p>
                      </div>
                      {openingError && (
                        <div
                          role="alert"
                          className="space-y-2 px-5 py-3 text-sm"
                        >
                          <p>{openingError}</p>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={openAppointment.isPending}
                            onClick={() =>
                              openAppointment.mutate({
                                patientId,
                                appointmentId: appointmentIntent,
                              })
                            }
                          >
                            Reintentar consulta
                          </Button>
                        </div>
                      )}
                      <form
                        onSubmit={submitEncounter}
                        className="space-y-4 p-5"
                      >
                        {consultationFinalized ? (
                          <p className="text-muted-foreground text-sm">
                            La atención quedó finalizada. Su nota firmada está
                            disponible en la cronología y solo admite enmiendas.
                          </p>
                        ) : (
                          <>
                            <fieldset
                              disabled={
                                openAppointment.isPending ||
                                Boolean(openingError)
                              }
                              className="space-y-4"
                            >
                              <NoteTools
                                current={{
                                  subjective,
                                  objective,
                                  assessment,
                                  plan,
                                }}
                                onApply={(values) => {
                                  setSubjective(values.subjective);
                                  setObjective(values.objective);
                                  setAssessment(values.assessment);
                                  setPlan(values.plan);
                                }}
                              />
                              <div className="grid gap-4 sm:grid-cols-2">
                                <Field
                                  id="encounter-chief-complaint"
                                  label="Motivo de consulta"
                                >
                                  <Textarea
                                    id="encounter-chief-complaint"
                                    value={chiefComplaint}
                                    onChange={(event) =>
                                      setChiefComplaint(event.target.value)
                                    }
                                    maxLength={12_000}
                                  />
                                </Field>
                                <Field
                                  id="encounter-subjective"
                                  label="Subjetivo / evolución"
                                >
                                  <Textarea
                                    id="encounter-subjective"
                                    value={subjective}
                                    onChange={(event) =>
                                      setSubjective(event.target.value)
                                    }
                                    maxLength={12_000}
                                  />
                                </Field>
                                <Field
                                  id="encounter-objective"
                                  label="Objetivo / hallazgos"
                                >
                                  <Textarea
                                    id="encounter-objective"
                                    value={objective}
                                    onChange={(event) =>
                                      setObjective(event.target.value)
                                    }
                                    maxLength={12_000}
                                  />
                                </Field>
                                <Field
                                  id="encounter-assessment"
                                  label="Evaluación clínica"
                                >
                                  <Textarea
                                    id="encounter-assessment"
                                    value={assessment}
                                    onChange={(event) =>
                                      setAssessment(event.target.value)
                                    }
                                    maxLength={12_000}
                                  />
                                </Field>
                              </div>
                              <DiagnosisPicker
                                values={diagnoses}
                                onChange={setDiagnoses}
                              />
                              <Field
                                id="encounter-plan"
                                label="Plan de atención"
                              >
                                <Textarea
                                  id="encounter-plan"
                                  value={plan}
                                  onChange={(event) =>
                                    setPlan(event.target.value)
                                  }
                                  maxLength={12_000}
                                />
                              </Field>
                              <Field
                                id="encounter-patient-summary"
                                label="Resumen para el paciente"
                              >
                                <Textarea
                                  id="encounter-patient-summary"
                                  value={patientSummary}
                                  onChange={(event) =>
                                    setPatientSummary(event.target.value)
                                  }
                                  maxLength={12_000}
                                  placeholder="Indicaciones y próximos pasos en lenguaje claro"
                                />
                                <p className="text-muted-foreground mt-1 text-xs">
                                  Visible para el paciente al firmar la
                                  consulta. Las demás notas clínicas permanecen
                                  en el expediente profesional.
                                </p>
                              </Field>
                              <div className="flex flex-wrap justify-end gap-2">
                                {encounterId && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    className="h-9"
                                    disabled={signEncounter.isPending}
                                    onClick={() =>
                                      setSigningEncounterId(encounterId)
                                    }
                                  >
                                    <Check className="mr-1.5 h-4 w-4" />{" "}
                                    Finalizar y firmar
                                  </Button>
                                )}
                                <Button
                                  type="submit"
                                  className="h-9"
                                  disabled={
                                    createEncounter.isPending ||
                                    updateEncounter.isPending
                                  }
                                >
                                  <PencilLine className="mr-1.5 h-4 w-4" />
                                  Guardar borrador
                                </Button>
                              </div>
                            </fieldset>
                          </>
                        )}
                      </form>
                    </section>

                    <section className="material-card border-border bg-card relative rounded-2xl border">
                      <BeamOverlay radius={16} />
                      <div className="border-border border-b px-5 py-4">
                        <h2 className="text-foreground text-sm font-semibold">
                          Línea de tiempo
                        </h2>
                        <p className="text-muted-foreground mt-1 text-xs">
                          Consultas profesionales, tareas y mediciones
                          registradas.
                        </p>
                      </div>
                      <div className="divide-y divide-[#ebebeb]">
                        {result.appointmentIntakes.map((intake) => (
                          <article
                            key={intake.id}
                            className="bg-muted px-5 py-4"
                          >
                            <p className="text-foreground text-sm font-semibold">
                              Brief previo a la consulta
                            </p>
                            <p className="text-muted-foreground mt-1 text-xs">
                              {formatAppointmentDate(intake.date)} ·{" "}
                              {intake.time} ·{" "}
                              {intake.status === "PENDING"
                                ? "Por confirmar"
                                : "Cita registrada"}
                            </p>
                            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                              <div>
                                <dt className="font-medium">Síntomas</dt>
                                <dd className="text-muted-foreground whitespace-pre-wrap">
                                  {intake.intakeSymptoms}
                                </dd>
                              </div>
                              <div>
                                <dt className="font-medium">Alergias</dt>
                                <dd className="text-muted-foreground whitespace-pre-wrap">
                                  {intake.intakeAllergies || "No reportadas"}
                                </dd>
                              </div>
                              <div>
                                <dt className="font-medium">Medicamentos</dt>
                                <dd className="text-muted-foreground whitespace-pre-wrap">
                                  {intake.intakeMedications || "No reportados"}
                                </dd>
                              </div>
                              {intake.intakeContext && (
                                <div>
                                  <dt className="font-medium">
                                    Contexto adicional
                                  </dt>
                                  <dd className="text-muted-foreground whitespace-pre-wrap">
                                    {intake.intakeContext}
                                  </dd>
                                </div>
                              )}
                            </dl>
                          </article>
                        ))}
                        {result.encounters.map((encounter) => (
                          <article key={encounter.id} className="px-5 py-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="text-foreground text-sm font-medium">
                                  {encounter.chiefComplaint || "Consulta"}
                                </p>
                                <p className="text-muted-foreground mt-1 font-mono text-xs">
                                  {formatDate(encounter.encounterAt)} ·{" "}
                                  {encounter.status === "SIGNED"
                                    ? "Firmada"
                                    : "Borrador"}
                                </p>
                              </div>
                              {encounter.status === "DRAFT" && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => startEditingDraft(encounter)}
                                >
                                  Editar borrador
                                </Button>
                              )}
                              {encounter.status === "SIGNED" && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setAmendingEncounterId(encounter.id);
                                    setAmendmentReason("");
                                    setAmendmentAssessment("");
                                    setAmendmentPlan("");
                                    setAmendmentPatientSummary("");
                                  }}
                                >
                                  Registrar enmienda
                                </Button>
                              )}
                            </div>
                            {encounter.assessment && (
                              <p className="text-foreground mt-3 text-sm leading-6">
                                <strong className="text-foreground font-medium">
                                  Evaluación:
                                </strong>{" "}
                                {encounter.assessment}
                              </p>
                            )}
                            {encounter.diagnoses.length > 0 && (
                              <div className="mt-2 text-sm">
                                <p className="font-medium">
                                  Diagnósticos CIE-10
                                </p>
                                <ul className="text-muted-foreground">
                                  {encounter.diagnoses.map(
                                    ({ code, description, isPrimary }) => (
                                      <li key={code}>
                                        {code} · {description}
                                        {isPrimary
                                          ? " · Principal"
                                          : " · Secundario"}
                                      </li>
                                    ),
                                  )}
                                </ul>
                              </div>
                            )}
                            {encounter.plan && (
                              <p className="text-foreground mt-2 text-sm leading-6">
                                <strong className="text-foreground font-medium">
                                  Plan:
                                </strong>{" "}
                                {encounter.plan}
                              </p>
                            )}
                            {encounter.patientSummary && (
                              <p className="text-foreground mt-2 text-sm leading-6">
                                <strong className="text-foreground font-medium">
                                  Resumen para el paciente:
                                </strong>{" "}
                                {encounter.patientSummary}
                              </p>
                            )}
                            {encounter.status === "SIGNED" && (
                              <div className="border-border bg-muted mt-4 rounded-lg border p-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-foreground text-sm font-semibold">
                                    Recetas emitidas
                                  </p>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      setPrescriptionEncounterId(
                                        prescriptionEncounterId === encounter.id
                                          ? ""
                                          : encounter.id,
                                      )
                                    }
                                  >
                                    <Pill className="mr-1.5 size-4" /> Emitir
                                    receta
                                  </Button>
                                </div>
                                {encounter.prescriptions.length === 0 ? (
                                  <p className="text-muted-foreground mt-2 text-xs">
                                    No hay recetas emitidas para esta consulta.
                                  </p>
                                ) : (
                                  encounter.prescriptions.map(
                                    (prescription) => (
                                      <div
                                        key={prescription.id}
                                        className="border-border mt-3 border-t pt-3 text-sm"
                                      >
                                        <p className="font-medium">
                                          {prescription.voidedAt
                                            ? "Receta anulada"
                                            : "Receta vigente"}{" "}
                                          · {formatDate(prescription.issuedAt)}
                                        </p>
                                        {prescription.medications.map(
                                          (medication) => (
                                            <p
                                              key={medication.id}
                                              className="text-muted-foreground mt-1"
                                            >
                                              {medication.name} ·{" "}
                                              {medication.dose} ·{" "}
                                              {medication.frequency}
                                              {medication.duration
                                                ? ` · ${medication.duration}`
                                                : ""}
                                            </p>
                                          ),
                                        )}
                                        {prescription.voidReason && (
                                          <p className="text-destructive mt-1 text-xs">
                                            Motivo de anulación:{" "}
                                            {prescription.voidReason}
                                          </p>
                                        )}
                                        {!prescription.voidedAt && (
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            className="text-destructive mt-2"
                                            onClick={() => {
                                              setVoidingPrescriptionId(
                                                prescription.id,
                                              );
                                              setVoidReason("");
                                            }}
                                          >
                                            Anular receta
                                          </Button>
                                        )}
                                        {voidingPrescriptionId ===
                                          prescription.id && (
                                          <form
                                            className="mt-2 flex flex-col gap-2"
                                            onSubmit={(event) => {
                                              event.preventDefault();
                                              voidPrescription.mutate({
                                                prescriptionId: prescription.id,
                                                reason: voidReason.trim(),
                                              });
                                            }}
                                          >
                                            <Label
                                              htmlFor={`void-reason-${prescription.id}`}
                                            >
                                              Motivo de anulación
                                            </Label>
                                            <Input
                                              id={`void-reason-${prescription.id}`}
                                              value={voidReason}
                                              onChange={(event) =>
                                                setVoidReason(
                                                  event.target.value,
                                                )
                                              }
                                              minLength={5}
                                              maxLength={500}
                                              required
                                            />
                                            <div className="flex gap-2">
                                              <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() =>
                                                  setVoidingPrescriptionId("")
                                                }
                                              >
                                                Cancelar
                                              </Button>
                                              <Button
                                                type="submit"
                                                size="sm"
                                                variant="destructive"
                                                disabled={
                                                  voidPrescription.isPending
                                                }
                                              >
                                                Confirmar anulación
                                              </Button>
                                            </div>
                                          </form>
                                        )}
                                      </div>
                                    ),
                                  )
                                )}
                                {prescriptionEncounterId === encounter.id && (
                                  <form
                                    className="border-border mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2"
                                    onSubmit={(event) => {
                                      event.preventDefault();
                                      issuePrescription.mutate({
                                        encounterId: encounter.id,
                                        instructions:
                                          prescriptionInstructions.trim() ||
                                          undefined,
                                        medications: [
                                          {
                                            name: medicationName.trim(),
                                            dose: medicationDose.trim(),
                                            route:
                                              medicationRoute.trim() ||
                                              undefined,
                                            frequency:
                                              medicationFrequency.trim(),
                                            duration:
                                              medicationDuration.trim() ||
                                              undefined,
                                          },
                                        ],
                                      });
                                    }}
                                  >
                                    <Input
                                      aria-label="Medicamento"
                                      placeholder="Medicamento"
                                      required
                                      maxLength={160}
                                      value={medicationName}
                                      onChange={(event) =>
                                        setMedicationName(event.target.value)
                                      }
                                    />
                                    <Input
                                      aria-label="Dosis"
                                      placeholder="Dosis"
                                      required
                                      maxLength={160}
                                      value={medicationDose}
                                      onChange={(event) =>
                                        setMedicationDose(event.target.value)
                                      }
                                    />
                                    <Input
                                      aria-label="Vía de administración"
                                      placeholder="Vía de administración"
                                      maxLength={100}
                                      value={medicationRoute}
                                      onChange={(event) =>
                                        setMedicationRoute(event.target.value)
                                      }
                                    />
                                    <Input
                                      aria-label="Frecuencia"
                                      placeholder="Frecuencia"
                                      required
                                      maxLength={160}
                                      value={medicationFrequency}
                                      onChange={(event) =>
                                        setMedicationFrequency(
                                          event.target.value,
                                        )
                                      }
                                    />
                                    <Input
                                      aria-label="Duración"
                                      placeholder="Duración"
                                      maxLength={160}
                                      value={medicationDuration}
                                      onChange={(event) =>
                                        setMedicationDuration(
                                          event.target.value,
                                        )
                                      }
                                    />
                                    <Input
                                      aria-label="Indicaciones adicionales"
                                      placeholder="Indicaciones adicionales"
                                      maxLength={4000}
                                      value={prescriptionInstructions}
                                      onChange={(event) =>
                                        setPrescriptionInstructions(
                                          event.target.value,
                                        )
                                      }
                                    />
                                    <div className="flex justify-end gap-2 sm:col-span-2">
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() =>
                                          setPrescriptionEncounterId("")
                                        }
                                      >
                                        Cancelar
                                      </Button>
                                      <Button
                                        type="submit"
                                        size="sm"
                                        disabled={issuePrescription.isPending}
                                      >
                                        Emitir y compartir con paciente
                                      </Button>
                                    </div>
                                  </form>
                                )}
                              </div>
                            )}
                            {encounter.amendments.map((amendment) => (
                              <div
                                key={amendment.id}
                                className="border-border text-muted-foreground mt-3 border-l-2 pl-3 text-xs leading-5"
                              >
                                Enmienda del {formatDate(amendment.createdAt)}:{" "}
                                {amendment.reason}
                                {formatAmendmentChanges(amendment.changes).map(
                                  ([field, value]) => (
                                    <p
                                      key={field}
                                      className="text-muted-foreground mt-1"
                                    >
                                      {field}: {value}
                                    </p>
                                  ),
                                )}
                              </div>
                            ))}
                            {amendingEncounterId === encounter.id && (
                              <form
                                className="border-border bg-background mt-4 space-y-3 rounded-md border p-4"
                                onSubmit={(event) => {
                                  event.preventDefault();
                                  const changes = {
                                    ...(amendmentAssessment.trim()
                                      ? {
                                          assessment:
                                            amendmentAssessment.trim(),
                                        }
                                      : {}),
                                    ...(amendmentPlan.trim()
                                      ? { plan: amendmentPlan.trim() }
                                      : {}),
                                    ...(amendmentPatientSummary.trim()
                                      ? {
                                          patientSummary:
                                            amendmentPatientSummary.trim(),
                                        }
                                      : {}),
                                  };
                                  if (
                                    !amendmentReason.trim() ||
                                    Object.keys(changes).length === 0
                                  ) {
                                    toast.error(
                                      "Explica el motivo y agrega la corrección.",
                                    );
                                    return;
                                  }
                                  amendEncounter.mutate({
                                    encounterId: encounter.id,
                                    reason: amendmentReason.trim(),
                                    changes,
                                  });
                                }}
                              >
                                <p className="text-muted-foreground text-xs leading-5">
                                  La nota firmada se conserva. La corrección
                                  quedará como un registro separado con autor y
                                  fecha.
                                </p>
                                <div className="space-y-1.5">
                                  <Label
                                    htmlFor={`amendment-reason-${encounter.id}`}
                                  >
                                    Motivo de la enmienda
                                  </Label>
                                  <Textarea
                                    id={`amendment-reason-${encounter.id}`}
                                    value={amendmentReason}
                                    onChange={(event) =>
                                      setAmendmentReason(event.target.value)
                                    }
                                    maxLength={1_000}
                                    required
                                  />
                                </div>
                                <div className="grid gap-3 sm:grid-cols-2">
                                  <div className="space-y-1.5">
                                    <Label
                                      htmlFor={`amendment-assessment-${encounter.id}`}
                                    >
                                      Corrección de evaluación
                                    </Label>
                                    <Textarea
                                      id={`amendment-assessment-${encounter.id}`}
                                      value={amendmentAssessment}
                                      onChange={(event) =>
                                        setAmendmentAssessment(
                                          event.target.value,
                                        )
                                      }
                                      maxLength={12_000}
                                    />
                                  </div>
                                  <div className="space-y-1.5">
                                    <Label
                                      htmlFor={`amendment-plan-${encounter.id}`}
                                    >
                                      Corrección del plan
                                    </Label>
                                    <Textarea
                                      id={`amendment-plan-${encounter.id}`}
                                      value={amendmentPlan}
                                      onChange={(event) =>
                                        setAmendmentPlan(event.target.value)
                                      }
                                      maxLength={12_000}
                                    />
                                  </div>
                                </div>
                                <div className="space-y-1.5">
                                  <Label
                                    htmlFor={`amendment-patient-summary-${encounter.id}`}
                                  >
                                    Corrección del resumen para el paciente
                                  </Label>
                                  <Textarea
                                    id={`amendment-patient-summary-${encounter.id}`}
                                    value={amendmentPatientSummary}
                                    onChange={(event) =>
                                      setAmendmentPatientSummary(
                                        event.target.value,
                                      )
                                    }
                                    maxLength={12_000}
                                  />
                                </div>
                                <div className="flex justify-end gap-2">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setAmendingEncounterId("")}
                                  >
                                    Cerrar
                                  </Button>
                                  <Button
                                    type="submit"
                                    size="sm"
                                    disabled={amendEncounter.isPending}
                                  >
                                    Guardar enmienda
                                  </Button>
                                </div>
                              </form>
                            )}
                          </article>
                        ))}
                        {result.followUpTasks.map((task) => (
                          <article
                            key={task.id}
                            className="flex items-start gap-3 px-5 py-4"
                          >
                            <CalendarClock className="text-muted-foreground mt-0.5 h-4 w-4 shrink-0" />
                            <div>
                              <p className="text-foreground text-sm font-medium">
                                {task.title}
                              </p>
                              <p className="text-muted-foreground mt-1 text-xs">
                                {task.dueAt
                                  ? `Fecha límite ${formatDate(task.dueAt)}`
                                  : "Sin fecha límite"}{" "}
                                ·{" "}
                                {task.status === "COMPLETED"
                                  ? "Resuelto"
                                  : task.status === "CANCELLED"
                                    ? "Cancelado"
                                    : "Pendiente"}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                <span className="border-border bg-card text-muted-foreground rounded border px-2 py-0.5 text-xs">
                                  {followUpTaskTypeLabel(task.type)}
                                </span>
                                <span
                                  className={`rounded border px-2 py-0.5 text-xs ${followUpPriorityClass(task.priority)}`}
                                >
                                  Prioridad{" "}
                                  {followUpPriorityLabel(task.priority)}
                                </span>
                              </div>
                              {task.details && (
                                <p className="text-muted-foreground mt-2 text-sm leading-6">
                                  {task.details}
                                </p>
                              )}
                            </div>
                          </article>
                        ))}
                        {result.outcomeAssessments.map((assessment) => (
                          <article
                            key={assessment.id}
                            className="flex items-start gap-3 px-5 py-4"
                          >
                            <Activity className="text-muted-foreground mt-0.5 h-4 w-4 shrink-0" />
                            <div>
                              <p className="text-foreground text-sm font-medium">
                                {assessment.instrumentCode} · versión{" "}
                                {assessment.instrumentVersion}
                              </p>
                              <p className="text-muted-foreground mt-1 text-xs">
                                Puntuación{" "}
                                {assessment.score ?? "sin puntuación"} ·{" "}
                                {formatDate(assessment.measuredAt)}
                              </p>
                            </div>
                          </article>
                        ))}
                        {result.clinicalObservations
                          .filter((observation) => !observation.voidedAt)
                          .map((observation) => (
                            <article
                              key={observation.id}
                              className="flex items-start gap-3 px-5 py-4"
                            >
                              <Activity className="text-muted-foreground mt-0.5 h-4 w-4 shrink-0" />
                              <div>
                                <p className="text-foreground text-sm font-medium">
                                  {clinicalObservationCatalog[
                                    observation.code as ClinicalObservationCode
                                  ]?.label ?? observation.code}
                                </p>
                                <p className="text-muted-foreground mt-1 text-xs">
                                  {observation.value} {observation.unit} ·{" "}
                                  {formatDate(observation.measuredAt)}
                                </p>
                              </div>
                            </article>
                          ))}
                        {result.appointmentIntakes.length +
                          result.encounters.length +
                          result.followUpTasks.length +
                          result.outcomeAssessments.length +
                          result.clinicalObservations.length ===
                          0 && (
                          <p className="text-muted-foreground px-5 py-10 text-center text-sm">
                            Aún no hay actividad clínica registrada.
                          </p>
                        )}
                      </div>
                    </section>

                    <OutcomeTrendPanel
                      episodeId={episodeId}
                      assessments={result.outcomeAssessments}
                    />
                    <div id="clinical-vital-signs" className="scroll-mt-6">
                      <ObservationPanel
                        patientId={patientId}
                        episodeId={episodeId}
                        observations={result.clinicalObservations}
                      />
                    </div>
                  </div>

                  <aside className="space-y-6">
                    <section className="material-card border-border bg-card relative rounded-2xl border">
                      <BeamOverlay radius={16} />
                      <div className="border-border border-b px-5 py-4">
                        <h2 className="text-foreground text-sm font-semibold">
                          Siguiente paso
                        </h2>
                        <p className="text-muted-foreground mt-1 text-xs">
                          Crea una tarea concreta con responsable y fecha.
                        </p>
                      </div>
                      <form onSubmit={submitTask} className="space-y-4 p-5">
                        <div className="space-y-1.5">
                          <Label htmlFor="follow-up-title">Tarea</Label>
                          <Input
                            id="follow-up-title"
                            value={taskTitle}
                            onChange={(event) =>
                              setTaskTitle(event.target.value)
                            }
                            placeholder="Ej. Revisar resultado"
                            maxLength={160}
                            required
                          />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-1.5">
                            <Label htmlFor="follow-up-type">Tipo</Label>
                            <select
                              id="follow-up-type"
                              value={taskType}
                              onChange={(event) =>
                                setTaskType(
                                  event.target.value as FollowUpTaskType,
                                )
                              }
                              className="border-border bg-card text-foreground h-9 w-full rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/20"
                            >
                              {followUpTypes.map((type) => (
                                <option key={type.value} value={type.value}>
                                  {type.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="follow-up-priority">
                              Prioridad
                            </Label>
                            <select
                              id="follow-up-priority"
                              value={taskPriority}
                              onChange={(event) =>
                                setTaskPriority(
                                  event.target.value as FollowUpTaskPriority,
                                )
                              }
                              className="border-border bg-card text-foreground h-9 w-full rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/20"
                            >
                              {followUpPriorities.map((priority) => (
                                <option
                                  key={priority.value}
                                  value={priority.value}
                                >
                                  {priority.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="follow-up-assignee">
                            Responsable
                          </Label>
                          <select
                            id="follow-up-assignee"
                            value={taskAssigneeId}
                            onChange={(event) =>
                              setTaskAssigneeId(event.target.value)
                            }
                            disabled={membersQuery.isLoading}
                            className="border-border bg-card text-foreground h-9 w-full rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/20 disabled:cursor-wait disabled:opacity-60"
                          >
                            <option value="">Yo</option>
                            {teamDoctors.map((member) => (
                              <option key={member.userId} value={member.userId}>
                                {member.user.name || "Doctor"}
                              </option>
                            ))}
                          </select>
                          <p className="text-muted-foreground text-xs">
                            Si eliges a otra persona del equipo, el seguimiento
                            aparecerá en su bandeja.
                          </p>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="follow-up-due">Fecha límite</Label>
                          <Input
                            id="follow-up-due"
                            type="datetime-local"
                            value={taskDueAt}
                            onChange={(event) =>
                              setTaskDueAt(event.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="follow-up-details">
                            Nota interna
                          </Label>
                          <Textarea
                            id="follow-up-details"
                            value={taskDetails}
                            onChange={(event) =>
                              setTaskDetails(event.target.value)
                            }
                            maxLength={4_000}
                            placeholder="Contexto para el equipo clínico"
                          />
                        </div>
                        <Button
                          type="submit"
                          className="h-9 w-full"
                          disabled={
                            createTask.isPending ||
                            !episodeId ||
                            !taskTitle.trim()
                          }
                        >
                          <CalendarClock className="mr-1.5 h-4 w-4" /> Agregar
                          seguimiento
                        </Button>
                      </form>
                    </section>

                    <section className="material-card border-border bg-card relative rounded-2xl border">
                      <BeamOverlay radius={16} />
                      <div className="border-border border-b px-5 py-4">
                        <h2 className="text-foreground text-sm font-semibold">
                          Registrar medición
                        </h2>
                        <p className="text-muted-foreground mt-1 text-xs leading-5">
                          Captura el mismo instrumento y versión para comparar
                          su trayectoria.
                        </p>
                      </div>
                      <form onSubmit={submitOutcome} className="space-y-4 p-5">
                        <div className="space-y-1.5">
                          <Label htmlFor="instrument-code">
                            Código del instrumento
                          </Label>
                          <Input
                            id="instrument-code"
                            value={instrumentCode}
                            onChange={(event) =>
                              setInstrumentCode(event.target.value)
                            }
                            placeholder="Código acordado por el consultorio"
                            maxLength={80}
                            required
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="instrument-version">Versión</Label>
                          <Input
                            id="instrument-version"
                            value={instrumentVersion}
                            onChange={(event) =>
                              setInstrumentVersion(event.target.value)
                            }
                            placeholder="Ej. 1.0"
                            maxLength={40}
                            required
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <div className="space-y-1.5">
                            <Label htmlFor="score">Puntuación</Label>
                            <Input
                              id="score"
                              type="number"
                              step="any"
                              value={score}
                              onChange={(event) => setScore(event.target.value)}
                              required
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="score-min">Mín.</Label>
                            <Input
                              id="score-min"
                              type="number"
                              step="any"
                              value={scoreMin}
                              onChange={(event) =>
                                setScoreMin(event.target.value)
                              }
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="score-max">Máx.</Label>
                            <Input
                              id="score-max"
                              type="number"
                              step="any"
                              value={scoreMax}
                              onChange={(event) =>
                                setScoreMax(event.target.value)
                              }
                            />
                          </div>
                        </div>
                        <p className="text-muted-foreground text-xs leading-5">
                          El sistema sólo compara puntuaciones del mismo código
                          y versión; no determina si el cambio es clínicamente
                          favorable.
                        </p>
                        <Button
                          type="submit"
                          variant="outline"
                          className="h-9 w-full"
                          disabled={recordAssessment.isPending || !episodeId}
                        >
                          <Activity className="mr-1.5 h-4 w-4" /> Guardar
                          medición
                        </Button>
                      </form>
                    </section>

                    <section className="border-border bg-background rounded-lg border p-5">
                      <p className="text-foreground text-xs font-medium">
                        Antecedentes informados por el paciente
                      </p>
                      <p className="text-muted-foreground mt-1 text-xs">
                        Esta ficha es independiente de las notas profesionales.
                        {result.medicalHistoryAccess
                          ? "Última actualización: "
                          : "El paciente no ha autorizado compartir estos antecedentes con este consultorio."}
                        {result.patient.medicalHistory
                          ? formatDate(
                              result.patient.medicalHistory.lastUpdated,
                            )
                          : result.medicalHistoryAccess
                            ? "sin registro"
                            : ""}
                        {result.medicalHistoryAccess ? "." : null}
                      </p>
                      {result.patient.medicalHistory ? (
                        <div className="text-muted-foreground mt-3 space-y-2 text-xs leading-5">
                          <p>
                            <strong className="text-foreground font-medium">
                              Alergias:
                            </strong>{" "}
                            {result.patient.medicalHistory.allergies.join(
                              ", ",
                            ) || "No informadas"}
                          </p>
                          <p>
                            <strong className="text-foreground font-medium">
                              Medicamentos:
                            </strong>{" "}
                            {result.patient.medicalHistory.medications.join(
                              ", ",
                            ) || "No informados"}
                          </p>
                          <p>
                            <strong className="text-foreground font-medium">
                              Padecimientos:
                            </strong>{" "}
                            {result.patient.medicalHistory.chronicDiseases.join(
                              ", ",
                            ) || "No informados"}
                          </p>
                        </div>
                      ) : (
                        <p className="text-muted-foreground mt-3 text-xs">
                          No hay antecedentes capturados.
                        </p>
                      )}
                    </section>
                  </aside>
                </section>
              </>
            )}
          </div>
          <AlertDialog
            open={Boolean(signingEncounterId)}
            onOpenChange={(open) => {
              if (!open) setSigningEncounterId("");
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Finalizar y firmar consulta</AlertDialogTitle>
                <AlertDialogDescription>
                  Se guardarán tus cambios, se cerrará la cita y la nota quedará
                  firmada. Las correcciones posteriores se agregan como
                  enmiendas con motivo y fecha.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={signEncounter.isPending}>
                  Volver al borrador
                </AlertDialogCancel>
                <AlertDialogAction
                  disabled={
                    signEncounter.isPending || updateEncounter.isPending
                  }
                  onClick={async (event) => {
                    event.preventDefault();
                    const id = signingEncounterId;
                    if (
                      !id ||
                      signEncounter.isPending ||
                      updateEncounter.isPending
                    )
                      return;
                    try {
                      const saved = await updateEncounter.mutateAsync({
                        encounterId: id,
                        chiefComplaint: chiefComplaint.trim() || null,
                        subjective: subjective.trim() || null,
                        objective: objective.trim() || null,
                        assessment: assessment.trim() || null,
                        diagnoses,
                        plan: plan.trim() || null,
                        patientSummary: patientSummary.trim() || null,
                      });
                      if (saved.error) {
                        toast.error(saved.message);
                        return;
                      }
                      await signEncounter.mutateAsync({ encounterId: id });
                    } catch (error) {
                      if (!signEncounter.isError)
                        toast.error(
                          error instanceof Error
                            ? error.message
                            : "No se pudo finalizar.",
                        );
                    }
                  }}
                >
                  {signEncounter.isPending || updateEncounter.isPending
                    ? "Finalizando…"
                    : "Finalizar y firmar"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <AlertDialog
            open={exportConfirmOpen}
            onOpenChange={setExportConfirmOpen}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Exportar expediente clínico</AlertDialogTitle>
                <AlertDialogDescription>
                  Se descargará un archivo PDF con tus consultas, recetas,
                  seguimientos, mediciones y citas de este paciente en el
                  consultorio actual. Los documentos se incluyen como metadatos
                  y se descargan por separado. Guarda el archivo en un lugar
                  seguro.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={() => void exportClinicalRecord()}>
                  Descargar PDF
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </main>
      </ProductShell>
    </DashboardWrapper>
  );
}

function OutcomeTrendPanel({
  episodeId,
  assessments,
}: {
  episodeId: string;
  assessments: OutcomePoint[];
}) {
  const episodeAssessments = assessments.filter(
    (assessment) => assessment.episodeId === episodeId,
  );
  const instruments = Array.from(
    new Map(
      episodeAssessments.map((assessment) => [
        JSON.stringify([
          assessment.instrumentCode,
          assessment.instrumentVersion,
        ]),
        {
          key: JSON.stringify([
            assessment.instrumentCode,
            assessment.instrumentVersion,
          ]),
          code: assessment.instrumentCode,
          version: assessment.instrumentVersion,
        },
      ]),
    ).values(),
  );
  const [selectedKey, setSelectedKey] = useState("");
  const selected =
    instruments.find((item) => item.key === selectedKey) ?? instruments[0];
  const trend = api.clinical.outcomeTrend.useQuery(
    {
      episodeId,
      instrumentCode: selected?.code ?? "",
      instrumentVersion: selected?.version ?? "",
    },
    { enabled: Boolean(episodeId && selected) },
  );
  const points =
    trend.data?.result?.points.filter((point) => point.score !== null) ?? [];
  const scores = points.map((point) => point.score ?? 0);
  const lowest = Math.min(...scores);
  const highest = Math.max(...scores);
  const spread = highest - lowest || 1;
  const chartPoints = points
    .map((point, index) => {
      const x =
        points.length === 1 ? 50 : 5 + (index / (points.length - 1)) * 90;
      const y = 34 - (((point.score ?? lowest) - lowest) / spread) * 28;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <section className="material-card border-border bg-card relative rounded-2xl border">
      <BeamOverlay radius={16} />
      <div className="border-border border-b px-5 py-4">
        <h2 className="text-foreground text-sm font-semibold">
          Trayectoria de resultados
        </h2>
        <p className="text-muted-foreground mt-1 text-xs leading-5">
          Compara mediciones del mismo instrumento y versión.
        </p>
      </div>
      {instruments.length === 0 ? (
        <p className="text-muted-foreground px-5 py-8 text-sm">
          Registra mediciones para ver su evolución.
        </p>
      ) : (
        <div className="space-y-4 p-5">
          <label className="block max-w-sm">
            <span className="text-muted-foreground mb-1.5 block text-xs">
              Instrumento
            </span>
            <select
              value={selected?.key ?? ""}
              onChange={(event) => setSelectedKey(event.target.value)}
              className="border-border bg-card text-foreground h-9 w-full rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#171717]/20"
            >
              {instruments.map((instrument) => (
                <option key={instrument.key} value={instrument.key}>
                  {instrument.code} · v{instrument.version}
                </option>
              ))}
            </select>
          </label>
          {trend.isLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : points.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No hay puntuaciones completas para comparar.
            </p>
          ) : (
            <>
              <div className="border-border bg-background rounded-md border px-3 py-2">
                <svg
                  viewBox="0 0 100 40"
                  role="img"
                  aria-label={`Trayectoria de ${selected?.code}, ${points.length} mediciones`}
                  className="h-24 w-full overflow-visible"
                  preserveAspectRatio="none"
                >
                  {points.length > 1 && (
                    <polyline
                      points={chartPoints}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      vectorEffect="non-scaling-stroke"
                      className="text-muted-foreground"
                    />
                  )}
                  {points.map((point, index) => {
                    const x =
                      points.length === 1
                        ? 50
                        : 5 + (index / (points.length - 1)) * 90;
                    const y =
                      34 - (((point.score ?? lowest) - lowest) / spread) * 28;
                    return (
                      <circle
                        key={point.id}
                        cx={x}
                        cy={y}
                        r="2.2"
                        className="fill-[#171717]"
                      />
                    );
                  })}
                </svg>
                <div className="text-muted-foreground flex justify-between font-mono text-xs">
                  <span>
                    {new Intl.DateTimeFormat("es-MX", {
                      dateStyle: "medium",
                    }).format(new Date(points[0]!.measuredAt))}
                  </span>
                  <span>
                    {new Intl.DateTimeFormat("es-MX", {
                      dateStyle: "medium",
                    }).format(new Date(points.at(-1)!.measuredAt))}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <p className="text-muted-foreground">Inicial</p>
                  <p className="text-foreground mt-1 font-mono text-sm">
                    {trend.data?.result?.baselineScore ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Actual</p>
                  <p className="text-foreground mt-1 font-mono text-sm">
                    {trend.data?.result?.latestScore ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Cambio</p>
                  <p className="text-foreground mt-1 font-mono text-sm">
                    {trend.data?.result?.changeFromBaseline === null ||
                    trend.data?.result?.changeFromBaseline === undefined
                      ? "—"
                      : `${trend.data.result.changeFromBaseline > 0 ? "+" : ""}${trend.data.result.changeFromBaseline}`}
                  </p>
                </div>
              </div>
              <p className="text-muted-foreground text-xs leading-5">
                La gráfica muestra la variación numérica; el sentido clínico
                depende del instrumento y del criterio del profesional.
              </p>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function formatAmendmentChanges(value: unknown): Array<[string, string]> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return [];
  }
  const labels: Record<string, string> = {
    chiefComplaint: "Motivo",
    subjective: "Subjetivo",
    objective: "Objetivo",
    assessment: "Evaluación",
    plan: "Plan",
  };
  return Object.entries(value as Record<string, unknown>).map(
    ([key, entry]) =>
      [
        labels[key] ?? key,
        typeof entry === "string"
          ? entry
          : (JSON.stringify(entry) ?? String(entry)),
      ] as [string, string],
  );
}

function clinicalFileCategoryLabel(category: string) {
  const labels: Record<string, string> = {
    LAB_RESULT: "Laboratorio",
    IMAGING: "Imagen médica",
    PRESCRIPTION: "Receta",
    REFERRAL: "Referencia",
    CONSENT: "Consentimiento",
    OTHER: "Otro",
  };
  return labels[category] ?? "Documento";
}

export default function ClinicalPatientPage(props: Props) {
  return (
    <Suspense fallback={<p className="p-5 text-sm">Preparando expediente…</p>}>
      <ClinicalPatientView {...props} />
    </Suspense>
  );
}
