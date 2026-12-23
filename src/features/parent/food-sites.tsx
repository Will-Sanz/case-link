"use client";
import { useRef, useState, type FormEvent } from "react";
import { ArrowRight, MapPin } from "iconoir-react";
import { foodSiteDayLabels } from "@/lib/parent/food-access-alternatives";
import type { FoodSiteResult } from "@/lib/parent/food-sites";
import { getProgram } from "@/lib/parent/programs";
import { displayDate } from "./api";
import { VisitPlan } from "./visit-plan";
import { ParentLoading, ServiceError } from "./feedback";
import { useParentResource } from "./use-parent-resource";
import { useParentLocale } from "./parent-locale";
import styles from "./parent.module.css";
function dialable(phone?: string | null) {
  const digits = phone?.replace(/[^+\d]/g, "");
  return digits && /^\+?\d{7,15}$/.test(digits) ? digits : null;
}

export function FoodSiteEntries({ sites, id, focused = false, onTryAnother }: {
  sites: FoodSiteResult["sites"]; id: string; focused?: boolean; onTryAnother?: (id: number) => void;
}) {
  const Details = focused ? "div" : "details";
  const { t } = useParentLocale();
  return (
        <ul className={`${styles.resourceList} ${styles.foodSites}`} id={id}>
          {sites.map((site) => (
            <li key={site.id}>
              <h3 lang="">{site.name}</h3>
              {site.category && (
                <p className={styles.small}>
                  <strong lang="">{site.category}</strong>
                </p>
              )}
              <p lang="" className={`${styles.inline} ${styles.small}`}>
                <MapPin width={17} height={17} aria-hidden="true" />
                {site.address}, {site.zip}
              </p>
              <div className={styles.inline}>
                {site.phoneNumber && dialable(site.phoneNumber) && (
                  <a
                    className={styles.textLink}
                    href={"tel:" + dialable(site.phoneNumber)}
                  >{t("Call {phone}").replace("{phone}", site.phoneNumber)}</a>
                )}
                {!focused && site.website && (
                  <a className={styles.textLink} href={site.website}>{t("Location website")}</a>
                )}
              </div>
              {(site.hours.length > 0 || site.serviceAreaNotes) && (
                <Details className={styles.resourceDetails}>
                  {!focused && <summary>{t("Listed hours & service details")}</summary>}
                  {site.hours.length > 0 && (
                    <dl className={styles.hoursList}>
                      {site.hours.map((hours) => (
                        <div key={hours.day}>
                          <dt>{t(foodSiteDayLabels[hours.day])}</dt>
                          <dd lang="">
                            {hours.windows.join(", ")}
                            {hours.notes && (
                              <span>
                                {hours.windows.length > 0 ? " · " : ""}
                                {hours.notes}
                              </span>
                            )}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {site.serviceAreaNotes && <p lang="">{site.serviceAreaNotes}</p>}
                </Details>
              )}
              {focused && onTryAnother && <VisitPlan kind="food" name={site.name}
                address={site.address + ", " + site.zip} phone={site.phoneNumber}
                onTryAnother={() => onTryAnother(site.id)} />}
            </li>
          ))}
        </ul>
  );
}

// A delivery warehouse is never a pickup destination. A conflicting record
// cannot supply a reliable contact, even when another observation says delivery.
function foodAccessOptions(data: FoodSiteResult) {
  const locations: FoodSiteResult["sites"] = [];
  const delivery: { id: number; name: string; phone: string }[] = [];
  for (const site of data.sites) {
    const observations = data.sourceObservations?.filter(item => item.id === site.id) ?? [];
    if (observations.some(item => item.state !== "delivery_only")) continue;
    const description = [site.category, site.serviceAreaNotes].join(" ");
    if (observations.length || /\bdelivery[\s-]*only\b/i.test(description)) {
      if (site.phoneNumber && dialable(site.phoneNumber)) {
        delivery.push({ id: site.id, name: site.name, phone: site.phoneNumber });
      }
    } else if (!/\bno pick[\s-]*up\b/i.test(description)) {
      locations.push(site);
    }
  }
  return { locations, delivery };
}

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "America/New_York" });

function FoodSiteResults({ zip, focused }: { zip: string; focused: boolean }) {
  const { locale, t } = useParentLocale();
  const [visited, setVisited] = useState<number[]>([]);
  const listStart = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const { data, error, loading, reload } = useParentResource<FoodSiteResult>(
    `/food-sites?zip=${encodeURIComponent(zip)}`,
  );
  if (loading)
    return <ParentLoading label="Checking the City’s food listings" />;
  const finder = focused && <a href="https://www.phila.gov/food/" rel="noreferrer" className={styles.textLink}>
    {t("Open the City’s full food finder")}
  </a>;
  if (error) return <><ServiceError error={error} retry={reload} />{finder}</>;
  if (!data) return null;
  const { locations: all, delivery } = foodAccessOptions(data);
  const locations = all.filter(site => !visited.includes(site.id));
  if (focused) {
    const day = weekday.format(new Date(data.checkedAt));
    // Prioritize today's published windows without inferring the site is open or stocked.
    const listed = (site: FoodSiteResult["sites"][number]) =>
      site.hours.some(h => foodSiteDayLabels[h.day] === day && h.windows.length);
    locations.sort((a, b) => Number(listed(b)) - Number(listed(a)));
  }
  const retry = (id: number) => {
    setVisited(ids => [...ids, id]);
    listStart.current?.focus();
  };
  return (
    <>
      <p className={styles.hint} ref={listStart} tabIndex={-1}>{t(focused ? "City listings for {zip}, checked {date}." : "City listings for {zip} · checked {date}. This is a directory check, not confirmation from a location.").replace("{zip}", zip).replace("{date}", displayDate(data.checkedAt, true, locale))}</p>
      {visited.length > 0 && (
        <button type="button" className={styles.quiet} onClick={() => { setVisited([]); listStart.current?.focus(); }}>
          {locale === "es" ? "Volver a mostrar todos los lugares" : "Show all locations again"}
        </button>
      )}
      {locations.length > 0 && (
        <p className={styles.hint}>
          {t(focused
            ? "Call before you go to check hours, who can visit and what’s available. A listing is not a reservation."
            : "Location names and notes appear as published by the source.")}
        </p>
      )}
      {locations.length ? (
        <FoodSiteEntries focused={focused} onTryAnother={retry} id="food-location-results" sites={locations.slice(0, expanded ? undefined : 3)} />
      ) : (
        <p className={styles.small}>
          {visited.length ? (locale === "es" ? "Pruebe con otro código postal o consulte el mapa de la ciudad." : "Try a nearby ZIP or check the City map for more options.") : t(focused || data.sites.length > 0
            ? "No pickup locations found in {zip}. Try another ZIP code nearby."
            : "No current City listings were returned for {zip}. Nearby help may still be available. Check the City finder for other locations.").replace("{zip}", zip)}
        </p>
      )}
      {!locations.length && finder}
      {locations.length > 3 && (
        <button
          className={styles.quiet}
          aria-expanded={expanded}
          aria-controls="food-location-results"
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? t("Show fewer locations") : t("See {n} more city-listed locations").replace("{n}", String(locations.length - 3))}
        </button>
      )}
      {delivery.length > 0 && (
        <>
          <h3 className={styles.space}>{t("Delivery only")}</h3>
          <p>{t("No pickup at these sites. Call to check delivery options.")}</p>
          <ul className={styles.resourceList}>
            {delivery.map(({ id, name, phone }) => (
              <li key={id}>
                <a className={styles.textLink} href={"tel:" + dialable(phone)}>
                  {name} · {t("Call {phone}").replace("{phone}", phone)}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {data.moreSitesAvailable && (
        <p className={styles.hint}>{t(focused ? "The City has more listings. See “Get help without an account” below." : "The City has more listings. Use its full finder to explore additional options.")}</p>
      )}
    </>
  );
}

export function FoodSites({ zip, initialZip, focused = false }: {
  zip?: string; initialZip?: string; focused?: boolean;
}) {
  const { locale, t } = useParentLocale();
  const pennsylvaniaWic = getProgram("wic-pa");
  const [draft, setDraft] = useState(initialZip ?? "");
  const [searchZip, setSearchZip] = useState("");
  const selectedZip = zip ?? searchZip;
  const [error, setError] = useState("");
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^191\d{2}$/.test(draft)) {
      setError(
        focused ? "Enter a Philadelphia ZIP code beginning with 191."
          : "Enter a Philadelphia ZIP code beginning with 191, or use the City’s full finder below.",
      );
      return;
    }
    setSearchZip(draft);
    setError("");
  }
  return (
    <section lang={locale} className={`${styles.surface} ${styles.foodSites}`} aria-labelledby="food-sites-title">
      <h2 id="food-sites-title">{t("Food locations near your ZIP")}</h2>
      {!focused && <p className={styles.small}>{t("City-listed locations. Confirm hours, eligibility and food availability before traveling. A listing is not a reservation or a confirmed pickup.")}</p>}
      {!zip && (
        <form
          className={`${styles.inline} ${styles.resourceSearch}`}
          onSubmit={search}
          noValidate={focused}
        >
          <div className={styles.field}>
            <label htmlFor="food-site-zip">{t("Philadelphia ZIP code")}</label>
            <input
              id="food-site-zip"
              className={styles.input}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                if (focused) {
                  setError("");
                  setSearchZip("");
                }
              }}
              required
              inputMode="numeric"
              pattern="[0-9]{5}"
              maxLength={5}
              autoComplete="postal-code"
              aria-invalid={!!error}
              aria-describedby={error ? "food-site-zip-error" : undefined}
            />
          </div>
          <button className={styles.secondary}>{t("Find food locations")}</button>
        </form>
      )}
      {error && (
        <p id="food-site-zip-error" role="alert" className={styles.error}>
          {t(error)}
        </p>
      )}
      {/^191\d{2}$/.test(selectedZip) ? (
        <div className={styles.resourceResults} aria-live="polite">
          <FoodSiteResults key={selectedZip} zip={selectedZip} focused={focused} />
        </div>
      ) : (
        zip && (
          <p className={styles.hint}>{t("The connected listings cover Philadelphia ZIP codes. Use the full finder to check nearby options.")}</p>
        )
      )}
      {!focused && (
        <>
          <a
            className={`${styles.textLink} ${styles.resourceDirect}`}
            href="https://www.phila.gov/food/"
          >{t("Open the City’s full food finder")}{" "}
            <ArrowRight width={16} height={16} aria-hidden="true" />
          </a>
          <details className={styles.resourceDetails}>
            <summary>{t("More food and WIC resources")}</summary>
            <p>{t("Share Community Fridge & Pantry is outside 2901 W. Hunting Park Avenue, Philadelphia. Share publishes 24-hour access without paperwork. Food depends on donations; stock is unknown and nothing is reserved.")}</p>
            <p className={styles.hint}>{t("Share source reviewed November 17, 2026. Check the operator’s current instructions before traveling. Other fridges can have different hours. No delivery, interpreter or physical-access arrangement is confirmed.")}</p>
            <div className={styles.serviceLinks}>
              <a className={styles.textLink} href="https://www.sharefoodprogram.org/community-fridges/">{t("Read Share’s fridge access instructions")}</a>
              <a className={styles.textLink} href="https://www.sharefoodprogram.org/find-food/">{t("Open Share’s food finder")}</a>
              <a className={styles.textLink} href="https://www.feedingamerica.org/need-help-find-food">{t("Feeding America’s food bank finder")}</a>
              <a className={styles.textLink} href="https://www.feedingamerica.org/need-help-find-food/wic">{t("Feeding America’s WIC guide")}</a>
              {pennsylvaniaWic && <a className={styles.textLink} href={pennsylvaniaWic.officialUrl}>{t("Request a Pennsylvania WIC appointment")}</a>}
            </div>
            <p>{t("Some finder locations offer delivery only. Check each service’s rules; a warehouse address is not a walk-in food site. If one visit does not work out, use the City or Share finder for another option. A listing or a visit does not mean food was received.")}</p>
          </details>
        </>
      )}
    </section>
  );
}
