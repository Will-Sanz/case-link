// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ParentLocaleProvider } from "./parent-locale";
import { ParentShell } from "./parent-shell";
import { ParentLanding } from "./landing";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(cleanup);

it("keeps the original recognition and complete policy/contact access on the homepage", () => {
  render(
    <ParentShell showRecognition>
      <p>Parent support</p>
    </ParentShell>,
  );
  expect(
    screen
      .getByRole("link", { name: /Selected for OpenAI's inaugural/ })
      .getAttribute("href"),
  ).toBe("https://openai.com/index/introducing-chatgpt-futures-class-of-2026/");
  expect(screen.getAllByRole("link", { name: "CaseLink home" })).toHaveLength(
    2,
  );
  const footer = within(screen.getByRole("navigation", { name: "Footer" }));
  expect(footer.getByRole("link", { name: "How it works" }).getAttribute("href")).toBe("/product");
  expect(
    footer.getByRole("link", { name: "Data policy" }).getAttribute("href"),
  ).toBe("/support/privacy#data-policy");
  expect(
    footer.getByRole("link", { name: "Privacy policy" }).getAttribute("href"),
  ).toBe("/support/privacy");
  expect(
    footer.getByRole("link", { name: "Terms of service" }).getAttribute("href"),
  ).toBe("/support/terms");
  expect(
    footer.getByRole("link", { name: "Contact CaseLink" }).getAttribute("href"),
  ).toBe("mailto:willsanz23@gmail.com");
});

it("provides working food and urgent entry paths alongside the approved illustration", () => {
  render(
    <ParentShell>
      <ParentLanding />
    </ParentShell>,
  );
  const main = within(screen.getByRole("main"));
  expect(main.getByRole("heading", { level: 1 }).textContent).toBe("What do you need help with?");
  expect(main.getAllByRole("link").map(link => [link.textContent, link.getAttribute("href")])).toEqual([
    ["Food today", "/get-support?need=food-today"],
    ["Help buying groceries", "/get-support?need=groceries"],
    ["Utility bills", "/get-support?need=utilities"],
    ["Job support", "/get-support?need=jobs"],
  ]);
  const nav = within(screen.getByRole("navigation", { name: "Main navigation" }));
  expect(nav.getByRole("link", { name: "My support" }).getAttribute("href")).toBe("/my-support");
  expect(nav.getByRole("link", { name: "Get support" }).getAttribute("href")).toBe("/get-support");
  expect(nav.getByRole("link", { name: "Urgent help" }).getAttribute("href")).toBe("/support/help#urgent");
  expect(nav.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/sign-in");
  expect(screen.queryByRole("button", { name: "Ask CaseLink for assistance" })).toBeNull();
  expect(
    screen
      .getByRole("img", {
        name: /Illustration of a family unpacking groceries/,
      })
      .getAttribute("src"),
  ).toBeTruthy();
});

it("omits the recognition banner from the regular parent shell", () => {
  render(<ParentShell><p>Support page</p></ParentShell>);
  expect(screen.queryByRole("link", { name: /Selected for OpenAI's inaugural/ })).toBeNull();
});

it("changes the visible language without changing the destination of any service", () => {
  render(<ParentLocaleProvider initialLocale="en"><ParentShell><ParentLanding /></ParentShell></ParentLocaleProvider>);
  const main = within(screen.getByRole("main"));
  const links = () => main.getAllByRole("link").map(link => link.getAttribute("href"));
  const englishLinks = links();
  fireEvent.click(screen.getByRole("button", { name: "Español" }));
  expect(main.getByRole("heading").textContent).toBe("¿Con qué necesitas ayuda?");
  expect(main.getAllByRole("link").map(link => link.textContent)).toEqual([
    "Comida para hoy", "Ayuda para comprar comida", "Luz, gas y agua", "Apoyo laboral",
  ]);
  expect(links()).toEqual(englishLinks);
  fireEvent.click(screen.getByRole("button", { name: "English" }));
  expect(main.getByRole("heading").textContent).toBe("What do you need help with?");
});
