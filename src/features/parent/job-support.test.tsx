// @vitest-environment jsdom
import axe from "axe-core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ParentLanguageSelector, ParentLocaleProvider } from "./parent-locale";
import { JobSupport } from "./job-support";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

beforeEach(() => {
  vi.setSystemTime(new Date("2027-01-11T14:00:00Z"));
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function choose(name: string) {
  fireEvent.click(screen.getByRole("radio", { name }));
}

it("offers only public contact until the adult chooses a goal, then prepares the right conversation", () => {
  const { container } = render(<JobSupport />);
  expect(screen.getByRole("link").getAttribute("href")).toBe("tel:+18337505627");
  expect(container.querySelector("input:not([type=radio]), a[href^=http], details")).toBeNull();
  choose("My résumé");
  expect(screen.getByText(/one accomplishment/)).toBeTruthy();
  choose("Interviews");
  expect(screen.getByText(/what you did/)).toBeTruthy();
  choose("West Philadelphia");
  choose("Finding work");
  expect(screen.getByText(/shifts/)).toBeTruthy();
  const jobs = screen.getByRole("link", { name: "Search Pennsylvania jobs" });
  expect(jobs.getAttribute("href")).toBe("https://www.pacareerlink.pa.gov/jponline/");
  expect(jobs.getAttribute("rel")).toContain("noreferrer");
  choose("Interviews");
  expect(screen.queryByRole("link", { name: "Search Pennsylvania jobs" })).toBeNull();
  expect(screen.queryByText(/one accomplishment/)).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it.each([
  ["West Philadelphia", "5548 Chestnut", "2154733630", "wcl-1"],
  ["Suburban Station", "1617 John F. Kennedy", "2155572592", "sscl"],
  ["North Philadelphia", "4261 N. 5th", "2159679711", "ncl-1"],
  ["Northwest Philadelphia", "5847 Germantown", "2159876503", "nwcl"],
])("offers only the selected %s center's public calendar, without disclosing choices", (name, address, number, code) => {
  const { container } = render(<JobSupport />);
  choose("My résumé");
  choose(name);
  expect(screen.getByText(new RegExp(address))).toBeTruthy();
  expect(container.querySelector('a[href="tel:+1' + number + '"]')).toBeTruthy();
  const calendar = screen.getByRole("link", { name: /Calendly/ });
  expect(calendar.getAttribute("href")).toBe("https://calendly.com/" + code + "/");
  expect(calendar.getAttribute("rel")).toContain("noreferrer");
  expect(screen.getByText(/Only the center/)).toBeTruthy();
  expect(container.querySelector("iframe")).toBeNull();
  const open = screen.getByRole("button", { name: "Check times here" });
  expect(open.getAttribute("aria-describedby")).toBe("calendar-privacy");
  fireEvent.click(open);
  const frame = container.querySelector("iframe")!;
  expect(frame.src).toBe(calendar.getAttribute("href"));
  expect(frame.getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(frame.getAttribute("sandbox")).toBe("allow-forms allow-same-origin allow-scripts");
  expect(frame.title).toContain(name);
  fireEvent.click(screen.getByRole("button", { name: "Close calendar" }));
  expect(container.querySelector("iframe")).toBeNull();
  fireEvent.click(open);
  expect(screen.getByText(/update my résumé for free/)).toBeTruthy();
  choose("Free workshops");
  expect(container.querySelector("iframe")).toBeNull();
  expect(screen.queryByText(new RegExp(address))).toBeNull();
  expect(container.querySelector('a[href*=calendly]')).toBeNull();
  expect(screen.getByText(/PA.gov/)).toBeTruthy();
  expect(screen.getByRole("link", { name: /workshop calendar/ }).getAttribute("href")).toBe("https://pacareerlinkphl.org/workshops/");
  expect(fetch).not.toHaveBeenCalled();
});

it("keeps the chosen center and goal across display language changes", () => {
  render(<ParentLocaleProvider initialLocale="es"><ParentLanguageSelector /><JobSupport /></ParentLocaleProvider>);
  choose("Mi currículum");
  choose("Oeste de Filadelfia");
  expect(screen.getByText(/Solo el centro/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Ver horarios aquí" }));
  expect(screen.getByTitle(/Citas en PA CareerLink/)).toBeTruthy();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "en" } });
  expect(screen.getByRole("radio", { name: "My résumé", checked: true })).toBeTruthy();
  expect(screen.getByRole("radio", { name: "West Philadelphia", checked: true })).toBeTruthy();
  expect(screen.getByRole("link", { name: /Calendly/ }).getAttribute("href")).toBe("https://calendly.com/wcl-1/");
});

it("falls back to PA CareerLink's own directory when the date leaves the public review window", () => {
  const { container } = render(<JobSupport />);
  choose("Interviews");
  choose("West Philadelphia");
  vi.setSystemTime(new Date("2027-01-23T00:00:00Z"));
  fireEvent(document, new Event("visibilitychange"));
  expect(container.querySelector('a[href*=calendly], a[href="tel:+12154733630"]')).toBeNull();
  expect(screen.getByRole("link", { name: /current centers/ }).getAttribute("href")).toBe("https://pacareerlinkphl.org/contact-us/");
  expect(fetch).not.toHaveBeenCalled();
});

it.each(["en", "es"] as const)("exposes the center and workshop handoffs accessibly in %s", async locale => {
  render(<ParentLocaleProvider initialLocale={locale}><main><JobSupport /></main></ParentLocaleProvider>);
  choose(locale === "en" ? "Interviews" : "Entrevistas");
  for (const name of ["Suburban Station", locale === "en" ? "Free workshops" : "Talleres gratuitos"]) {
    choose(name);
    const audit = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
    expect(audit.violations).toEqual([]);
  }
});

it("lets a visitor try another center after a missed appointment without moving their report", () => {
  render(<ParentLocaleProvider initialLocale="es"><JobSupport /></ParentLocaleProvider>);
  choose("Mi currículum");
  choose("Oeste de Filadelfia");
  fireEvent.click(screen.getByRole("button", { name: /Ya pasó mi cita/i }));
  fireEvent.click(screen.getByRole("button", { name: "No" }));
  fireEvent.click(screen.getByRole("button", { name: "Elegir otra opción" }));
  expect(document.activeElement).toBe(screen.getByRole("group", { name: /Elija un centro/ }));
  expect(screen.getByRole("radio", { name: "Mi currículum", checked: true })).toBeTruthy();
  expect(screen.queryByRole("link", { name: /Calendly/ })).toBeNull();
  choose("Suburban Station");
  expect(screen.queryByText(/Indicó que no asistió/)).toBeNull();
  expect(screen.getByRole("link", { name: /Calendly/ }).getAttribute("href")).toBe("https://calendly.com/sscl/");
  expect(fetch).not.toHaveBeenCalled();
});

it("withholds detailed handoffs when opening the page after review expiry", () => {
  vi.setSystemTime(new Date("2027-01-23T00:00:00Z"));
  const { container } = render(<JobSupport />);
  expect(container.querySelector("a[href^='tel:']")).toBeNull();
  choose("Finding work");
  expect(container.querySelector("a[href^='tel:'], a[href*=calendly], a[href*=jponline]")).toBeNull();
  expect(screen.queryByRole("radio", { name: "West Philadelphia" })).toBeNull();
  expect(screen.getByRole("link").getAttribute("href")).toBe("https://pacareerlinkphl.org/contact-us/");
});

it("does not carry an attendance report to a different service at the same center", () => {
  render(<JobSupport />);
  choose("Interviews");
  choose("West Philadelphia");
  fireEvent.click(screen.getByRole("button", { name: "My appointment has passed" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes" }));
  expect(screen.getByText(/You said you attended/)).toBeTruthy();
  choose("My résumé");
  expect(screen.queryByText(/You said you attended/)).toBeNull();
  expect(screen.getByRole("link", { name: /Calendly/ })).toBeTruthy();
});
