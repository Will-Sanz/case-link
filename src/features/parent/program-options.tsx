import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, Phone } from "iconoir-react";
import { NEED_LABELS, type SupportNeed } from "@/lib/parent/domain";
import { getProgram, publicResourceIsCurrent, SNAP_NEW_APPLICATION_URL } from "@/lib/parent/programs";
import { ParentApiError } from "./api";
import { ServiceError } from "./feedback";
import { Drawing } from "./landing-services";
import { useParentLocale } from "./parent-locale";
import styles from "./landing.module.css";

// Public customer service numbers checked Dec 23, 2026. These are calls, not booking integrations.
export const utilities = [
  // https://www.peco.com/SiteCollectionDocuments/PECO_Customer_Handbook_online.pdf
  { need: "electricity", label: "Electricity", action: "Help with my electric bill", provider: "PECO", phone: "800-494-4000" },
  // https://www.pgworks.com/contact
  { need: "gas", label: "Gas", action: "Help with my gas bill", provider: "PGW", phone: "215-235-1000" },
  // https://www.phila.gov/services/water-gas-utilities/water-shutoffs/restore-water-service/
  { need: "water", label: "Water", action: "Help with my water bill", provider: "Philadelphia Water", phone: "215-685-6300" },
] as const;

export function Call({ phone }: { phone: string }) {
  const { t } = useParentLocale();
  return (
    <a className={styles.call} href={`tel:+1${phone.replaceAll("-", "")}`}>
      <Phone width={21} height={21} aria-hidden="true" />
      {t("Call {phone}").replace("{phone}", phone)}
    </a>
  );
}

type ProgramNeed = Exclude<SupportNeed, "food_now">;

// Stable public starting points. These URLs never carry a household, draft or login token.
const routes = {
  snap_new: {
    url: SNAP_NEW_APPLICATION_URL,
    en: ["Apply through COMPASS", "You can start now, even if you’re unsure you qualify. Have your household and income information handy."],
    es: ["Solicitar por COMPASS", "Puede empezar ahora aunque no sepa si cumple los requisitos. Tenga a mano los datos de su hogar y sus ingresos."],
  },
  // https://www.compass.dhs.pa.gov/home/assets/documents/pdf/CompassCitizenQRG.pdf#page=11
  snap_renewal: {
    url: "https://www.compass.dhs.pa.gov/home/",
    en: ["Open COMPASS", "Check the due date on your renewal notice. Choose “Renew your benefits” in COMPASS and review what’s changed."],
    es: ["Abrir COMPASS", "Consulte la fecha límite en su aviso de renovación. Elija renovar sus beneficios en COMPASS y revise qué ha cambiado."],
  },
  // https://www.pa.gov/services/dhs/track-your-liheap-medicaid-snap-and-tanf-applications
  snap_pending: {
    url: "https://trackmybenefits.pa.gov/",
    en: ["Track my application with Pennsylvania", "The head of household can use their name, birth date, COMPASS application number and ZIP code. No COMPASS login needed."],
    es: ["Consultar mi solicitud en Pensilvania", "La persona a cargo del hogar puede usar su nombre, fecha de nacimiento, número de solicitud de COMPASS y código postal. No necesita iniciar sesión en COMPASS."],
  },
  // https://www.pa.gov/services/dhs/hearings-and-appeals-dhs
  snap_problem: {
    url: "https://www.pa.gov/agencies/dhs/contact/cao-information",
    en: ["Find my county assistance office", "Check the deadline on any notice and call the number it lists. For other SNAP questions, call the Philadelphia office below."],
    es: ["Buscar mi oficina de asistencia del condado", "Si recibió un aviso, revise la fecha límite y llame al número que figura allí. Para otras preguntas de SNAP, llame a la oficina de Filadelfia."],
  },
  wic_new: {
    url: getProgram("wic-pa")!.officialUrl,
    en: ["Request a WIC appointment", "Request a meeting online or by phone. Wait for WIC to confirm a time and tell you what to bring."],
    es: ["Pedir una cita de WIC", "Pida una cita por internet o por teléfono. Espere a que WIC confirme la hora y le indique qué debe llevar."],
  },
  wic_continuing: {
    url: "https://wic.health.pa.gov/familyportal/Contact",
    en: ["Find my WIC clinic", "Search by ZIP code or county. Ask your clinic about your next visit, benefits or a change to your appointment."],
    es: ["Buscar mi clínica de WIC", "Busque por código postal o condado. Consulte a su clínica sobre su próxima visita, sus beneficios o un cambio de cita."],
  },
  // https://www.peco.com/cdn/assets/v3/assets/blt1b5616c79bacadb4/blt9d4fc50508d00567/69f41a34626de91f304d9b8f/PECO_CAP_Application_2026_v2.pdf
  electricity: {
    url: getProgram("peco-cap")!.officialUrl,
    en: ["View PECO assistance", "For PECO’s Customer Assistance Program, have your account number and proof of income for adults in your household ready."],
    es: ["Ver ayuda de PECO", "Para el programa de asistencia de PECO, tenga a mano su número de cuenta y comprobantes de ingresos de los adultos de su hogar."],
  },
  gas: {
    url: "https://www.pgworks.com/about-your-bill/financial-support-programs/crp",
    en: ["View PGW’s gas discount program", "PGW asks for household income before taxes. Gather proof for the last 30 days or 12 months, whichever best reflects your annual income."],
    es: ["Ver el programa de descuentos de PGW", "Reúna comprobantes de ingresos del hogar antes de impuestos. PGW acepta los últimos 30 días o 12 meses. Elija el período que mejor refleje sus ingresos anuales."],
  },
  water: {
    url: getProgram("pwd-tap")!.officialUrl,
    en: ["Open the City’s water assistance page", "Gather proof of address and household income. Apply online or by mail. The City can’t accept documents by email."],
    es: ["Ver la ayuda de la Ciudad para el agua", "Reúna comprobantes de domicilio e ingresos del hogar. Presente la solicitud en línea o por correo postal. La Ciudad no acepta documentos por correo electrónico."],
  },
} satisfies Record<ProgramNeed, { url: string; en: [string, string]; es: [string, string] }>;

export function ProgramLink({ need, className }: { need: ProgramNeed; className: string }) {
  const { locale } = useParentLocale();
  const route = routes[need];
  const [label] = route[locale];
  const newTab = locale === "es" ? "se abre en otra pestaña" : "opens in a new tab";
  return (
    <a className={className} href={route.url} lang={locale} target="_blank" rel="noreferrer"
      aria-label={`${label} (${newTab})`}>
      {label} <ArrowUpRight width={22} height={22} aria-hidden="true" />
    </a>
  );
}

export function ProgramOptions({ need, error, retry }: {
  need: ProgramNeed; error: Error | null; retry: () => void;
}) {
  const { t, locale } = useParentLocale();
  const utility = utilities.find(item => item.need === need);
  const kind = utility ? "utility" : "benefit";
  const current = publicResourceIsCurrent(new Date(), "2026-12-23");
  // WIC contact is on the state appointment page. Philadelphia case support and COMPASS:
  // https://www.pa.gov/agencies/dhs/contact/cao-information
  // https://www.pa.gov/agencies/dhs/contact/compass
  const phone = utility?.phone ?? (need.startsWith("wic") ? "800-942-9467"
    : need === "snap_pending" || need === "snap_problem" ? "215-560-7226" : "800-692-7462");
  const returnTo = `/get-support?need=${need}`;
  return (
    <div lang={locale} className={styles.entry} data-kind={kind}>
      <Link className={styles.back} href={utility ? "/get-support?need=utilities" : "/get-support?need=groceries"}>
        <ArrowLeft width={20} height={20} aria-hidden="true" /> {t("Back")}
      </Link>
      <div className={styles.title}>
        <Drawing kind={kind} />
        <h1>{t(NEED_LABELS[need])}</h1>
      </div>
      {utility && <section>
        <p>{t("Shutoff notice or service already off? Call your provider now. An application doesn’t guarantee a shutoff hold.")}</p>
        <Call phone={phone} />
      </section>}
      <section>
        {current && <p>{routes[need][locale][1]}</p>}
        <ProgramLink need={need} className={styles.choice} />
        {!utility && current && <Call phone={phone} />}
      </section>
      {!error ? <p role="status">{t("Checking secure access")}…</p>
        : error instanceof ParentApiError && error.status === 401 ? (
          <Link className={styles.direct} href={`/sign-in?next=${encodeURIComponent(returnTo)}`} prefetch={false}>
            {locale === "es" ? "Iniciar sesión para prepararme con CaseLink" : "Sign in to prepare with CaseLink"}
            <ArrowRight width={22} height={22} aria-hidden="true" />
          </Link>
        ) : <ServiceError error={error} retry={retry} returnTo={returnTo} />}
    </div>
  );
}
