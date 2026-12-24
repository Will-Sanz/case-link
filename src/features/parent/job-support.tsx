"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight } from "iconoir-react";
import { publicResourceIsCurrent } from "@/lib/parent/programs";
import { useParentLocale } from "./parent-locale";
import { Call } from "./program-options";
import { VisitPlan } from "./visit-plan";
import landing from "./landing.module.css";
import styles from "./job-support.module.css";

const goals = [
  {
    en: "My résumé", es: "Mi currículum",
    ask: { en: "Could someone help me update my résumé for free?", es: "¿Podrían ayudarme a actualizar mi currículum sin costo?" },
    tip: {
      en: "Bring your résumé or a list of past jobs. Pick one accomplishment you want to highlight.",
      es: "Lleve su currículum o una lista de empleos anteriores. Elija un logro que quiera destacar.",
    },
  },
  {
    en: "Interviews", es: "Entrevistas",
    ask: { en: "Can I practice a job interview with someone for free?", es: "¿Puedo practicar una entrevista de trabajo con alguien sin costo?" },
    tip: {
      en: "Choose a problem you solved. Practice explaining what you did and what changed.",
      es: "Piense en un problema que resolvió. Practique cómo explicar qué hizo y qué cambió.",
    },
  },
  {
    en: "Finding work", es: "Buscar empleo", jobs: "https://www.pacareerlink.pa.gov/jponline/",
    ask: { en: "Could I meet with an advisor for free to look for job openings?", es: "¿Puedo reunirme con un asesor sin costo para buscar ofertas de trabajo?" },
    tip: {
      en: "List the jobs you’d try, the shifts you can work and how far you can travel.",
      es: "Anote los empleos que le interesan, los turnos que puede trabajar y hasta dónde puede viajar.",
    },
  },
];

// PA CareerLink's public schedules, checked Dec 23, 2026. These pages list
// several services. Only the center can confirm the type, location and time.
// https://pacareerlinkphl.org/contact-us/ · https://pacareerlinkphl.org/employment-services/
const centers = [
  { en: "West Philadelphia", es: "Oeste de Filadelfia", address: "5548 Chestnut St, Suite 101, Philadelphia, PA 19139", phone: "215-473-3630", tty: "267-792-3836", calendar: "wcl-1" },
  { en: "Suburban Station", es: "Suburban Station", address: "1617 John F. Kennedy Blvd, Philadelphia, PA 19103", phone: "215-557-2592", tty: "267-792-3835", calendar: "sscl" },
  { en: "North Philadelphia", es: "Norte de Filadelfia", address: "4261 N. 5th St, Philadelphia, PA 19140", phone: "215-967-9711", tty: "267-792-3834", calendar: "ncl-1" },
  { en: "Northwest Philadelphia", es: "Noroeste de Filadelfia", address: "5847 Germantown Ave, Philadelphia, PA 19144", phone: "215-987-6503", tty: "267-507-7675", calendar: "nwcl" },
];

function observeDate(check: () => void) {
  document.addEventListener("visibilitychange", check);
  return () => document.removeEventListener("visibilitychange", check);
}

const inReviewWindow = () => publicResourceIsCurrent(new Date(), "2026-12-23");

function CenterCalendar({ center }: { center: (typeof centers)[number] }) {
  const { locale } = useParentLocale();
  const es = locale === "es";
  const [open, setOpen] = useState(false);
  const url = "https://calendly.com/" + center.calendar + "/";
  return (
    <>
      <p id="calendar-privacy" className={styles.notice}>
        {es ? "Al abrir el calendario, Calendly recibirá datos de su navegador y podrá usar cookies. CaseLink no envía sus respuestas."
          : "Opening the calendar shares browser information with Calendly, which may use cookies. CaseLink doesn’t send your answers."}
      </p>
      <button type="button" className={styles.primary} aria-expanded={open} aria-describedby="calendar-privacy"
        onClick={() => setOpen(value => !value)}>
        {open ? (es ? "Cerrar el calendario" : "Close calendar") : (es ? "Ver horarios aquí" : "Check times here")}
      </button>
      {open && (
        <iframe className={styles.calendar} src={url} referrerPolicy="no-referrer"
          title={(es ? "Citas en " : "Appointments at ") + "PA CareerLink " + center[locale]}
          sandbox="allow-forms allow-same-origin allow-scripts" />
      )}
      <a className={styles.separate} href={url} target="_blank" rel="noopener noreferrer">
        {es ? "Abrir Calendly en otra pestaña" : "Open Calendly in a new tab"} <ArrowUpRight aria-hidden="true" />
      </a>
    </>
  );
}

export function JobSupport() {
  const { locale } = useParentLocale();
  const es = locale === "es";
  const [goal, setGoal] = useState<(typeof goals)[number]>();
  const [site, setSite] = useState<(typeof centers)[number] | "workshops">();
  const current = useSyncExternalStore(observeDate, inReviewWindow, () => false);
  const choices = useRef<HTMLFieldSetElement>(null);

  function tryAnother() {
    setSite(undefined);
    choices.current?.focus();
  }

  const center = site !== "workshops" && site;
  const phone = center ? center.phone : "833-750-5627";

  return (
    <section className={styles.card}>
      <h2>PA CareerLink® Philadelphia</h2>
      <fieldset className={styles.options}>
        <legend>{es ? "¿Con qué necesita ayuda?" : "What would you like help with?"}</legend>
        {goals.map(item => (
          <label key={item.en}>
            <input type="radio" name="job-goal" checked={item === goal} onChange={() => setGoal(item)} />
            {item[locale]}
          </label>
        ))}
      </fieldset>
      {goal && <p className={styles.tip} role="status">{goal.tip[locale]}</p>}
      {goal?.jobs && current && (
        <a className={landing.choice} href={goal.jobs} target="_blank" rel="noopener noreferrer">
          {es ? "Buscar empleo en Pensilvania" : "Search Pennsylvania jobs"} <ArrowUpRight aria-hidden="true" />
        </a>
      )}
      {goal && current && (
        <fieldset ref={choices} tabIndex={-1} className={styles.options}>
          <legend>{es ? "Elija un centro o un taller" : "Choose a center or a workshop"}</legend>
          <div className={styles.centers}>
            {centers.map(item => (
              <label key={item.calendar}>
                <input type="radio" name="job-site" checked={item === site} onChange={() => setSite(item)} />
                {item[locale]}
              </label>
            ))}
            <label>
              <input type="radio" name="job-site" checked={site === "workshops"} onChange={() => setSite("workshops")} />
              {es ? "Talleres gratuitos" : "Free workshops"}
            </label>
          </div>
        </fieldset>
      )}
      {!current ? (
        <>
          <p>{es ? "Consulte las direcciones y los horarios directamente con PA CareerLink." : "Check locations and hours directly with PA CareerLink."}</p>
          <a className={styles.primary} href="https://pacareerlinkphl.org/contact-us/" rel="noreferrer">
            {es ? "Ver los centros actuales" : "See current centers"} <ArrowUpRight aria-hidden="true" />
          </a>
        </>
      ) : (
        <>
          {!goal && <p>{es ? "Elija una opción para ver los centros y sus calendarios. También puede llamar para pedir ayuda."
            : "Choose a goal to see local centers and their calendars, or call for help."}</p>}
          {center && (
            <>
              <p lang="en" role="status">{center.address}</p>
              <p>{es ? "Revise el tipo de cita antes de elegir la hora. Solo el centro puede confirmar, cambiar o cancelar la cita." : "Check the service before choosing a time. Only the center can confirm, change or cancel your appointment."}</p>
              <CenterCalendar key={center.calendar} center={center} />
            </>
          )}
          {site === "workshops" && (
            <>
              <p>{es ? "Para inscribirse se necesita una cuenta de PA.gov. Consulte la ubicación o el enlace virtual en su confirmación." : "You’ll need a PA.gov account to register. Check your confirmation for the location or online link."}</p>
              <a className={styles.primary} href="https://pacareerlinkphl.org/workshops/" target="_blank" rel="noopener noreferrer">
                {es ? "Ver calendario de talleres" : "Open workshop calendar"} <ArrowUpRight aria-hidden="true" />
              </a>
            </>
          )}
          {goal && center && <p><strong>{es ? "Qué decir" : "What to say"}</strong> “{goal.ask[locale]}”</p>}
          <div className={styles.contact}>
            <Call phone={phone} />
            {center && <a className={landing.call} href={`tel:+1${center.tty.replaceAll("-", "")}`}>TTY {center.tty}</a>}
          </div>
          {goal && site && (
            <VisitPlan
              key={goal.en + (center ? center.calendar : "workshops")}
              kind="job"
              name={center ? `PA CareerLink® ${center.en}` : "PA CareerLink® Philadelphia"}
              address={center ? center.address : undefined}
              phone={phone}
              onTryAnother={tryAnother}
            />
          )}
        </>
      )}
    </section>
  );
}
