"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type StepState = { step: number; direction: "forward" | "back" | null };

const historyStep = () =>
  (window.history.state as { bookingStep?: number } | null)?.bookingStep;

/**
 * Each step owns a history entry, so the phone's back gesture returns to the
 * previous step instead of leaving the booking and losing what was written.
 */
export function useBookingStep(furthestStep: number) {
  const [{ step, direction }, setState] = useState<StepState>({
    step: 0,
    direction: null,
  });
  const entryStep = useRef(0);
  const furthest = useRef(furthestStep);
  useEffect(() => {
    furthest.current = furthestStep;
  }, [furthestStep]);

  const show = useCallback((next: number) => {
    setState((current) =>
      current.step === next
        ? current
        : { step: next, direction: next > current.step ? "forward" : "back" },
    );
  }, []);

  useEffect(() => {
    const onPopState = () =>
      show(Math.min(historyStep() ?? entryStep.current, furthest.current));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [show]);

  /** The step this visit opens on; it does not animate or add history. */
  const start = useCallback((next: number) => {
    entryStep.current = next;
    setState({ step: next, direction: null });
  }, []);

  const advance = useCallback(
    (next: number) => {
      window.history.pushState({ bookingStep: next }, "");
      show(next);
    },
    [show],
  );

  const back = useCallback(() => {
    if (step === 0) return;
    if (historyStep() === step) {
      window.history.back();
      return;
    }
    entryStep.current = step - 1;
    show(step - 1);
  }, [show, step]);

  return { step, direction, start, advance, back };
}
