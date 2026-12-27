"use client";

import { Button } from "~/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { api } from "~/trpc/react";
import { toast } from "sonner";

export function DepositRefund({ appointmentId }: { appointmentId: string }) {
  const utils = api.useUtils();
  const refund = api.payments.refundDeposit.useMutation({
    onSuccess: () => toast.success("Reembolso solicitado a Stripe"),
    onError: (error) => toast.error(error.message),
    onSettled: async () => {
      await Promise.all([
        utils.payments.invalidate(),
        utils.appointments.invalidate(),
      ]);
    },
  });
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={refund.isPending}>
          Reembolsar
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Reembolsar anticipo</AlertDialogTitle>
          <AlertDialogDescription>
            Se devolverá el saldo del anticipo a la tarjeta del paciente.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Volver</AlertDialogCancel>
          <AlertDialogAction onClick={() => refund.mutate({ appointmentId })}>
            Reembolsar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
