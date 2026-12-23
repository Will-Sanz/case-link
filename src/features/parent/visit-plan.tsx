"use client";

import { useId, useState } from "react";
import { Calendar } from "iconoir-react";
import { useParentLocale } from "./parent-locale";
import styles from "./visit-plan.module.css";

type Visit = {
  kind: "food" | "job";
  name: string;
  address?: string;
  phone?: string | null;
  onTryAnother?: () => void;
};

// Source listings are untrusted. Keep each value inside one iCalendar TEXT property.
function calendarText(value: string) {
  return value.replace(/[\ud800-\udfff]/gu, "\uFFFD").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/[\\,;]/g, "\\$&");
}
function fold(line: string) {
  const encoder = new TextEncoder();
  let bytes = 0, result = "";
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) { result += "\r\n "; bytes = 1; }
    bytes += size;
    result += char;
  }
  return result;
}

function reminder(visit: Visit, day: string, created: Date, es: boolean) {
  const details = [visit.name, visit.address, visit.phone,
    es ? "Confirme los detalles antes de ir. Esto no es una reserva." : "Check details before going. This is a personal reminder only."];
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CaseLink//Reminder//EN", "BEGIN:VEVENT",
    "UID:" + created.getTime() + "-" + visit.kind + "@thecaselink.com",
    "DTSTAMP:" + created.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z"),
    "DTSTART;VALUE=DATE:" + day.replaceAll("-", ""), "TRANSP:TRANSPARENT",
    "SUMMARY:" + (es ? "Recordatorio personal" : "Personal reminder"),
    "DESCRIPTION:" + calendarText(details.filter(Boolean).join(" · ")),
    "END:VEVENT", "END:VCALENDAR", "",
  ];
  return "data:text/calendar;charset=utf-8," + encodeURIComponent(lines.map(fold).join("\r\n"));
}

const phillyDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" });

export function VisitPlan(visit: Visit) {
  const es = useParentLocale().locale === "es";
  const question = useId();
  const food = visit.kind === "food";
  const [created, setCreated] = useState<Date>();
  const [day, setDay] = useState("");
  const [report, setReport] = useState<"ask" | "yes" | "no">();
  const today = created && phillyDate.format(created);

  return (
    <div className={styles.plan} role="group" aria-label={visit.name}>
      <button type="button" aria-expanded={!!created} onClick={() => {
        const now = new Date();
        setCreated(created ? undefined : now);
        setDay(phillyDate.format(now));
      }}>
        <Calendar width={20} height={20} aria-hidden="true" />
        {es ? "Recordatorio en mi calendario" : "Calendar reminder"}
      </button>
      {created && today && (
        <div className={styles.panel}>
          <label>{es ? "Fecha del recordatorio" : "Reminder date"}
            <input type="date" min={today} value={day} onChange={e => setDay(e.target.value)} />
          </label>
          <p>{es ? "El archivo incluye los datos del lugar. Ábralo en su calendario para guardarlo. No se reserva nada." : "The file includes the location’s details. Open it in your calendar to save it. Nothing is booked."}</p>
          {day >= today && /^\d{4}-\d\d-\d\d$/.test(day) && (
            <a download="CaseLink.ics" href={reminder(visit, day, created, es)}>
              {es ? "Descargar recordatorio" : "Download reminder"}
            </a>
          )}
        </div>
      )}
      <button type="button" aria-expanded={!!report} onClick={() => setReport(report ? undefined : "ask")}>
        {food ? (es ? "Ya fui" : "I already visited") : (es ? "Ya pasó mi cita" : "My appointment has passed")}
      </button>
      {report && (
        <div className={styles.panel}>
          <p id={question}>{food ? (es ? "¿Recibió comida?" : "Did you get food?") : (es ? "¿Asistió?" : "Did you attend?")}</p>
          <div className={styles.buttons} role="group" aria-labelledby={question}>
            <button type="button" aria-pressed={report === "yes"} onClick={() => setReport("yes")}>{es ? "Sí" : "Yes"}</button>
            <button type="button" aria-pressed={report === "no"} onClick={() => setReport("no")}>No</button>
          </div>
          {report !== "ask" && <>
            <p role="status">{food
              ? report === "yes" ? (es ? "Indicó que recibió comida." : "You said you got food.") : (es ? "Indicó que no recibió comida." : "You said you didn’t get food.")
              : report === "yes" ? (es ? "Indicó que asistió." : "You said you attended.") : (es ? "Indicó que no asistió." : "You said you didn’t attend.")}
              {" "}{es ? "Su respuesta solo aparece en esta página." : "Your answer stays on this page."}</p>
            {report === "no" && visit.onTryAnother &&
              <button type="button" onClick={visit.onTryAnother}>{es ? "Elegir otra opción" : "Choose another option"}</button>}
          </>}
        </div>
      )}
    </div>
  );
}
