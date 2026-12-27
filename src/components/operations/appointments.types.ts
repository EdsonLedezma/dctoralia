export type DailyAppointment = {
  id: string;
  time: string;
  date: string;
  duration: number;
  timezone?: string;
  status: string;
  modality?: "PRESENCIAL" | "VIDEO";
  rawStatus: "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
  onlinePaid?: boolean;
  refundPending?: boolean;
  checkedInAt?: Date | null;
  consultationStartedAt?: Date | null;
  reason?: string | null;
  patient: {
    id: string;
    name: string;
    phone?: string;
  };
  service: {
    id: string;
    name: string;
  };
  location?: {
    id: string;
    name: string;
  } | null;
};
