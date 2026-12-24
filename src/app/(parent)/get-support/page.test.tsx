// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ParentLocaleProvider } from "@/features/parent/parent-locale";
import GetSupportPage from "./page";
import { safeReturnPath } from "@/features/parent/api";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it("preserves the existing account recovery origin and closed email-code mode for inline sign-in", async () => {
  vi.stubEnv("CASELINK_PARENT_ACCOUNT_MODE", "existing");
  vi.stubEnv("CASELINK_PARENT_RECOVERY_SITE_URL", "https://original.example.invalid");
  vi.stubEnv("CASELINK_PARENT_EMAIL_CODE_ENABLED", "0");
  const page = await GetSupportPage({ searchParams: Promise.resolve({}) });
  expect(page.props.signInOptions).toEqual({ existingAccountRecovery: true, recoveryHref: "https://original.example.invalid/forgot-password", emailCodeAvailable: false });
});
it("offers all support options after the short intake", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: false, error: "Sign in required." }, { status: 401 })));
  const page = await GetSupportPage({ searchParams: Promise.resolve({}) });
  render(page);
  expect(screen.queryByRole("button", { name: "See all support options" })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "No" }));
  fireEvent.change(screen.getByLabelText("ZIP code"), { target: { value: "19104" } });
  fireEvent.click(screen.getByRole("button", { name: "Find support" }));
  fireEvent.click(await screen.findByRole("button", { name: "See all support options" }));
  expect(await screen.findByRole("heading", { name: "Let’s make the next steps easier." })).toBeTruthy();
  expect(await screen.findByLabelText("Your email address")).toBeTruthy();
});
it("preserves the direct all-support destination through sign-in", async () => {
  expect(safeReturnPath("/get-support?need=all")).toBe("/get-support?need=all");
  const destination = await GetSupportPage({ searchParams: Promise.resolve({ need: "all" }) });
  expect(destination.props.initialNeed).toBe("all");
});

it.each([
  ["food-today", "Comida para hoy", ["food_now"]],
  ["groceries", "Ayuda para comprar comida", ["snap_new", "snap_renewal", "snap_pending", "snap_problem", "wic_new", "wic_continuing"]],
  ["utilities", "Luz, gas y agua", ["electricity", "gas", "water"]],
  ["jobs", "Apoyo laboral", []],
] as const)("opens %s without requesting private information or silently starting work", async (need, title, programs) => {
  vi.setSystemTime(new Date("2027-01-11T16:00:00Z"));
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const page = await GetSupportPage({ searchParams: Promise.resolve({ need }) });
  const { container } = render(<ParentLocaleProvider initialLocale="es">{page}</ParentLocaleProvider>);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
  expect(screen.getByRole("link", { name: "Atrás" }).getAttribute("href")).toBe("/");
  expect(container.querySelector("details, a[href^='http'], input[type='password']")).toBeNull();
  const links = screen.getAllByRole("link").map(link => link.getAttribute("href"));
  expect(links.filter(href => href?.startsWith("/get-support"))).toEqual(programs.map(program => `/get-support?need=${program}`));
  for (const program of programs) {
    const destination = await GetSupportPage({ searchParams: Promise.resolve({ need: program }) });
    expect(destination.props.initialNeed).toBe(program);
    expect(safeReturnPath(`/get-support?need=${program}`)).toBe(`/get-support?need=${program}`);
  }
  if (need === "jobs") {
    expect(links).toEqual(["/", "tel:+18337505627"]);
    expect(screen.getByText(/ver los centros y sus calendarios/)).toBeTruthy();
  } else {
    expect(links).toContain("/support/help#urgent");
  }
  if (need === "groceries") {
    expect(screen.getByRole("link", { name: "Quiero solicitar SNAP" }).getAttribute("href")).toBe("/get-support?need=snap_new");
    expect(screen.getByRole("link", { name: "Espero una respuesta sobre SNAP" }).getAttribute("href")).toBe("/get-support?need=snap_pending");
    expect(screen.queryByRole("link", { name: /consultar una solicitud pendiente/i })).toBeNull();
  }
  if (need === "food-today") expect(screen.getByLabelText("Código postal de Filadelfia")).toBeTruthy();
  if (need === "utilities") {
    expect(links.filter(href => href?.startsWith("tel:"))).toEqual(["tel:+18004944000", "tel:+12152351000", "tel:+12156856300"]);
    expect(screen.getByText(/Llame a su proveedor ahora/)).toBeTruthy();
  }
  expect(fetch).not.toHaveBeenCalled();
});
