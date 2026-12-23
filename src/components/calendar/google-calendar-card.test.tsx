import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { GoogleCalendarCard } from "./google-calendar-card";

vi.mock("~/trpc/react", () => ({
  api: { googleCalendar: { status: { useQuery: () => ({ data: null }) } } },
}));

it("renders no Google Calendar section when the server reports the integration disabled", () => {
  expect(renderToStaticMarkup(<GoogleCalendarCard />)).toBe("");
});
