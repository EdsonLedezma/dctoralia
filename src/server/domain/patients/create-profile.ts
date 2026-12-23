import type { Prisma } from "@prisma/client";

export function patientProfileData(input: {
  userId: string;
  phone: string;
  birthDate?: Date | null;
  gender?: string | null;
  address?: string;
}): Prisma.PatientCreateManyInput {
  return {
    userId: input.userId,
    phone: input.phone,
    birthDate: input.birthDate,
    gender: input.gender,
    address: input.address,
  };
}

export function clinicPatientData(input: {
  clinicId: string;
  patientId: string;
  addedByUserId: string;
  importNotes?: string | null;
}): Prisma.ClinicPatientCreateManyInput {
  return {
    clinicId: input.clinicId,
    patientId: input.patientId,
    addedByUserId: input.addedByUserId,
    importNotes: input.importNotes,
  };
}
