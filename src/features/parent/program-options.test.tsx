// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ParentIntake } from "./intake";
import { ParentLocaleProvider } from "./parent-locale";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

beforeEach(() => {
  vi.setSystemTime(new Date("2026-12-24T12:00:00Z"));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: false }, { status: 401 })));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const routes = [
  ["snap_new", "www.compass.dhs.pa.gov/intake/#/getstarted", "8006927462", /household/i, /hogar/i],
  ["snap_renewal", "www.compass.dhs.pa.gov/home/", "8006927462", /renewal notice/i, /aviso de renovación/i],
  ["snap_pending", "trackmybenefits.pa.gov/", "2155607226", /application number/i, /número de solicitud/i],
  ["snap_problem", "www.pa.gov/agencies/dhs/contact/cao-information", "2155607226", /deadline/i, /fecha límite/i],
  ["wic_new", "www.pa.gov/services/health/request-a-pre-application-appointment-with-a-wic-specialist", "8009429467", /confirm.*time/i, /confirm.*hora/i],
  ["wic_continuing", "wic.health.pa.gov/familyportal/Contact", "8009429467", /clinic/i, /clínica/i],
  ["electricity", "www.peco.com/my-account/customer-support/assistance-programs", "8004944000", /income/i, /ingresos/i],
  ["gas", "www.pgworks.com/about-your-bill/financial-support-programs/crp", "2152351000", /income/i, /ingresos/i],
  ["water", "www.phila.gov/services/payments-assistance-taxes/payment-plans-and-assistance-programs/senior-citizen-programs/apply-for-water-bill-customer-assistance/", "2156856300", /email/i, /correo electrónico/i],
] as const;

for (const locale of ["en", "es"] as const) {
  it.each(routes)("keeps %s accessible in " + locale + " before and without sign-in", async (need, url, phone, en, es) => {
    const { container } = render(<ParentLocaleProvider initialLocale={locale}><ParentIntake initialNeed={need} /></ParentLocaleProvider>);
    const official = container.querySelector("a[href^='https://']");
    expect(official?.getAttribute("href")).toBe("https://" + url);
    expect(official?.getAttribute("rel")).toContain("noreferrer");
    expect(official?.getAttribute("target")).toBe("_blank");
    expect(official?.getAttribute("aria-label")).toMatch(locale === "es" ? /otra pestaña/ : /new tab/);
    const login = await screen.findByRole("link", { name: /CaseLink/ });
    expect(login.getAttribute("href")).toBe("/sign-in?next=" + encodeURIComponent("/get-support?need=" + need));
    expect(container.querySelectorAll("a[href^='tel:']")).toHaveLength(1);
    expect(container.querySelector("a[href^='tel:']")?.getAttribute("href")).toBe("tel:+1" + phone);
    expect(container.textContent).toMatch(locale === "en" ? en : es);
    expect(container.querySelectorAll("a[href^='https://']")).toHaveLength(1);
    expect(container.querySelector("input, select, textarea, form, details")).toBeNull();
    if (["gas", "electricity", "water"].includes(need)) {
      expect(container.textContent).toMatch(locale === "en" ? /shutoff/i : /corte/i);
      expect(container.querySelector("a")?.getAttribute("href")).toBe("/get-support?need=utilities");
    } else {
      expect(container.querySelector("a")?.getAttribute("href")).toBe("/get-support?need=groceries");
    }
    for (const [url, init] of vi.mocked(fetch).mock.calls) {
      expect(url).toMatch(/^\/api\/parent\/(account|capabilities|authorization-window)$/);
      expect(init?.method ?? "GET").toBe("GET");
      expect(init?.body).toBeUndefined();
    }
  });
}

it("keeps the public link through a failed session check and restores private preparation only on a successful retry", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: false, error: "Please try again." }, { status: 503 })));
  const { container } = render(<ParentIntake initialNeed="snap_pending" />);
  await screen.findByRole("alert");
  expect(container.querySelector("a[href='https://trackmybenefits.pa.gov/']")).toBeTruthy();
  expect(container.querySelector("form")).toBeNull();
  vi.mocked(fetch).mockResolvedValue(Response.json({ account: { email: "fictional@example.invalid" } }));
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByLabelText("Household ZIP code");
  expect(container.querySelector("a[href='https://trackmybenefits.pa.gov/']")).toBeTruthy();
  expect(container.querySelector("a[href*='intake/']")).toBeNull();
});

it("retires dated advice without hiding the official route or urgent contacts", async () => {
  vi.setSystemTime(new Date("2027-02-04T12:00:00Z"));
  const { container } = render(<ParentIntake initialNeed="gas" />);
  await screen.findByRole("link", { name: /CaseLink/ });
  expect(container.querySelector("a[href='tel:+12152351000']")).toBeTruthy();
  expect(container.querySelector("a[href^='https://www.pgworks.com/']")).toBeTruthy();
  expect(container.textContent).not.toMatch(/income/i);
  expect(container.textContent).toMatch(/shutoff/i);
});
