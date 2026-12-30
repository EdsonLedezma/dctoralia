import { format } from "date-fns";
import { es } from "date-fns/locale";

const noon = (value: string) => new Date(`${value}T12:00:00`);

/** "Miércoles 30 de diciembre" */
export function dateLabel(value: string) {
  const text = format(noon(value), "EEEE d 'de' MMMM", { locale: es });
  return text.charAt(0).toUpperCase() + text.slice(1);
}
/** "mié 30 dic" */
export const shortDateLabel = (value: string) =>
  format(noon(value), "EEE d MMM", { locale: es });

export const dayParts = (value: string) => ({
  weekday: format(noon(value), "EEE", { locale: es }),
  day: format(noon(value), "d"),
  month: format(noon(value), "MMM", { locale: es }),
});
