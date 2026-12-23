import assert from "node:assert/strict";

// Only the public pages of the local build run here. No partner or family traffic.
export async function verifyPublicServices(browser, origin, capture) {
  assert.match(origin, /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/);
  const checkedAt = "2027-01-11T16:00:00Z";
  const site = { id: 1, name: "Example food pantry", zip: "19104", address: "100 Example Street",
    phoneNumber: "215-555-0123", hours: [{ day: "mon", windows: ["11 AM–2 PM"], notes: null }] };

  for (const locale of ["en", "es"]) {
    const es = locale === "es";
    const context = await browser.newContext({ reducedMotion: "reduce", serviceWorkers: "block" });
    const errors = [];
    let checkingProgram = false;
    try {
      await context.addCookies([{ name: "caselink-parent-ui-locale", value: locale, url: origin }]);
      await context.route("**/*", route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin !== origin || request.method() !== "GET") {
          errors.push([request.method(), url.origin]);
          return route.abort();
        }
        if (!url.pathname.startsWith("/api/")) return route.continue();
        if (checkingProgram && ["/api/parent/account", "/api/parent/capabilities", "/api/parent/authorization-window"].includes(url.pathname)) {
          return route.fulfill({ status: 401, json: { ok: false, error: "Sign in required." } });
        }
        if (url.pathname !== "/api/parent/food-sites") {
          errors.push(url.pathname);
          return route.abort();
        }
        const zip = url.searchParams.get("zip");
        if (zip === "19103") return route.fulfill({ status: 503, json: { ok: false, error: "Please try again." } });
        return route.fulfill({ json: { ok: true, checkedAt, sites: zip === site.zip ? [site] : [],
          sourceUrl: "https://www.phila.gov/food/", availability: "city_listed_unconfirmed", moreSitesAvailable: false } });
      });
      const page = await context.newPage();
      page.on("pageerror", error => errors.push(error.message));
      // Pin only this synthetic page to the public source review window.
      await page.clock.setFixedTime(new Date(checkedAt));
      const main = page.getByRole("main");
      for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: width < 768 ? 844 : 960 });
        const check = state => capture(page, `public-${locale}-${width}`, state);
        const reminder = async (state, name) => {
          await main.getByRole("button", { name: es ? /recordatorio en mi calendario/i : /calendar reminder/i }).click();
          const download = main.getByRole("link", { name: es ? /descargar recordatorio/i : /download reminder/i });
          const value = decodeURIComponent(await download.getAttribute("href")).replaceAll("\r\n ", "");
          assert.ok(value.includes(name) && value.includes("DTSTART;VALUE=DATE:20270111"));
          assert.doesNotMatch(value, /\r\n(?:ATTENDEE|ORGANIZER|METHOD):/i);
          await check(state);
        };
        for (const id of ["groceries", "utilities", "jobs", "food-today"]) {
          await page.goto(origin, { waitUntil: "networkidle" });
          if (id === "groceries") await check("home");
          const entry = main.locator(`a[href="/get-support?need=${id}"]`);
          const label = await entry.innerText();
          await entry.click();
          await main.getByRole("heading", { name: label.trim().replace(/\s+/g, " "), level: 1, exact: true }).waitFor();
          assert.equal(await main.locator("input[type=password], details").count(), 0);
          await check(id);
        }
        const search = async zip => {
          await main.locator("#food-site-zip").fill(zip);
          await main.locator("form button").click();
        };
        if (width === 390) {
          await search("19101");
          await main.getByText(es ? /No se encontraron lugares/ : /No pickup locations/).waitFor();
          await check("empty");
          await search("19103");
          await main.getByRole("alert").waitFor();
          await check("unavailable");
        }
        await search(site.zip);
        await main.getByRole("heading", { name: site.name }).waitFor();
        await reminder("food-reminder", site.name);
        await page.goto(origin + "/get-support?need=jobs", { waitUntil: "networkidle" });
        await main.getByRole("radio", { name: es ? "Mi currículum" : "My résumé", exact: true }).check();
        await main.getByRole("radio", { name: es ? "Oeste de Filadelfia" : "West Philadelphia", exact: true }).check();
        const calendar = main.getByRole("link", { name: /Calendly/ });
        assert.equal(await calendar.getAttribute("href"), "https://calendly.com/wcl-1/");
        assert.match(await calendar.getAttribute("rel"), /noreferrer/);
        await reminder("job-reminder", "PA CareerLink® West Philadelphia");
        if (width === 390) {
          checkingProgram = true;
          for (const [need, destination] of [
            ["snap_renewal", "https://www.compass.dhs.pa.gov/home/"],
            ["wic_new", "https://www.pa.gov/services/health/request-a-pre-application-appointment-with-a-wic-specialist"],
          ]) {
            await page.goto(origin + "/get-support?need=groceries", { waitUntil: "networkidle" });
            await main.locator(`a[href="/get-support?need=${need}"]`).click();
            await main.locator('a[href^="/sign-in?next="]').waitFor();
            const direct = main.locator('a[href^="https://"]');
            assert.equal(await direct.getAttribute("href"), destination);
            assert.match(await direct.getAttribute("rel"), /noreferrer/);
            assert.equal(await main.locator("input, textarea, select, form").count(), 0);
            await check(need);
          }
          checkingProgram = false;
        }
        assert.deepEqual(errors, []);
        console.log("Public services, calendar files and network boundaries verified", locale, width);
      }
    } finally {
      await context.close();
    }
  }
}
