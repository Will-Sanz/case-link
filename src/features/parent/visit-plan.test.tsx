// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ParentLocaleProvider } from "./parent-locale";
import { VisitPlan } from "./visit-plan";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it("offers a Philadelphia-day calendar reminder with escaped public details and no invitation or network call", () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-01-02T02:00:00Z") });
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  render(<VisitPlan kind="food" name={"Café, Inc.;\\\r\nATTENDEE:xxx"} address={"Ñ".repeat(120)} phone="215-555-0123" />);
  fireEvent.click(screen.getByRole("button", { name: /calendar reminder/i }));
  const date = screen.getByLabelText("Reminder date");
  expect((date as HTMLInputElement).min).toBe("2027-01-01");
  fireEvent.change(date, {target: {value: "2026-12-31"}});
  expect(screen.queryByRole("link")).toBeNull();
  fireEvent.change(date, {target: {value: "2027-01-03"}});
  const link = screen.getByRole("link", {name: /download reminder/i});
  const data = decodeURIComponent(link.getAttribute("href")!.split(",")[1]);
  expect(data).toContain("DTSTART;VALUE=DATE:20270103\r\n");
  expect(data).toContain("TRANSP:TRANSPARENT");
  expect(data).toContain("Café\\, Inc.\\;");
  expect(data).not.toMatch(/\r\n(?:ATTENDEE|ORGANIZER|METHOD|VALARM):/i);
  expect(data.split("\r\n").every(line => new TextEncoder().encode(line).length <= 75)).toBe(true);
  expect(data.replaceAll("\r\n ", "")).toContain("Ñ".repeat(120));
  expect(fetch).not.toHaveBeenCalled();
});

it("attributes the result to the visitor and offers another option after a missed visit in Spanish", () => {
  const retry = vi.fn();
  render(<ParentLocaleProvider initialLocale="es"><VisitPlan kind="job" name="Centro" onTryAnother={retry} /></ParentLocaleProvider>);
  fireEvent.click(screen.getByRole("button", {name: /Ya pasó mi cita/i}));
  fireEvent.click(screen.getByRole("button", {name: "No"}));
  expect(screen.getByRole("status").textContent).toContain("Indicó que no asistió");
  fireEvent.click(screen.getByRole("button", {name: "Elegir otra opción"}));
  expect(retry).toHaveBeenCalledOnce();
});

it("labels each response and keeps a calendar usable with malformed public text", () => {
  render(<VisitPlan kind="food" name="Warehouse A" address={"5 \ud800 Road 📍"} />);
  expect(screen.getByRole("group", { name: "Warehouse A" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Calendar reminder" }));
  const href = screen.getByRole("link", { name: "Download reminder" }).getAttribute("href")!;
  expect(decodeURIComponent(href)).toContain("5 � Road 📍");
  fireEvent.click(screen.getByRole("button", { name: "I already visited" }));
  expect(screen.getByRole("group", { name: "Did you get food?" })).toBeTruthy();
});
