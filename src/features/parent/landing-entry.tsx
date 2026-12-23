"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Phone } from "iconoir-react";
import type { SupportNeed } from "@/lib/parent/domain";
import { FoodSites } from "./food-sites";
import { Drawing, type Service } from "./landing-services";
import { useParentLocale } from "./parent-locale";
import styles from "./landing.module.css";

// Public customer service numbers checked Dec 23, 2026. These are calls, not booking integrations.
const utilities = [
  // https://www.peco.com/SiteCollectionDocuments/PECO_Customer_Handbook_online.pdf
  { need: "electricity", label: "Electricity", action: "Help with my electric bill", provider: "PECO", phone: "800-494-4000" },
  // https://www.pgworks.com/contact
  { need: "gas", label: "Gas", action: "Help with my gas bill", provider: "PGW", phone: "215-235-1000" },
  // https://www.phila.gov/services/water-gas-utilities/water-shutoffs/restore-water-service/
  { need: "water", label: "Water", action: "Help with my water bill", provider: "Philadelphia Water", phone: "215-685-6300" },
] as const;

function Program({ need, label }: { need: SupportNeed; label: string }) {
  const { t } = useParentLocale();
  return (
    <Link className={styles.choice} href={`/get-support?need=${need}`} prefetch={false}>
      {t(label)}
      <ArrowRight width={22} height={22} aria-hidden="true" />
    </Link>
  );
}

function Call({ phone }: { phone: string }) {
  const { t } = useParentLocale();
  return (
    <a className={styles.call} href={`tel:+1${phone.replaceAll("-", "")}`}>
      <Phone width={21} height={21} aria-hidden="true" />
      {t("Call {phone}").replace("{phone}", phone)}
    </a>
  );
}

export function ServiceEntry({ service }: { service: Service }) {
  const { t, locale } = useParentLocale();
  return (
    <div lang={locale} className={styles.entry} data-kind={service.kind}>
      <Link className={styles.back} href="/">
        <ArrowLeft width={20} height={20} aria-hidden="true" />
        {t("Back")}
      </Link>
      <div className={styles.title}>
        <Drawing kind={service.kind} />
        <h1>{t(service.title)}</h1>
      </div>
      {service.kind === "food" && (
        <>
          <FoodSites focused />
          <Program need="food_now" label="Plan a food pickup with CaseLink" />
        </>
      )}
      {service.kind === "benefit" && (
        <>
          <section>
            <h2>{t("SNAP for groceries")}</h2>
            <Program need="snap_new" label="Apply for SNAP" />
            <Program need="snap_renewal" label="Renew SNAP" />
            <Program need="snap_pending" label="Check a pending application" />
            <Program need="snap_problem" label="Help with a notice or benefit problem" />
          </section>
          <section>
            <h2>{t("WIC during pregnancy and for young families")}</h2>
            <Program need="wic_new" label="Apply for WIC" />
            <Program need="wic_continuing" label="Continue WIC support" />
          </section>
        </>
      )}
      {service.kind === "utility" && (
        <>
          <p>{t("Shutoff notice or service already off? Call your provider now. An application doesn’t guarantee a shutoff hold.")}</p>
          {utilities.map(({ need, label, action, provider, phone }) => (
            <section className={styles.utility} key={need}>
              <h2>{t(label)} · {provider}</h2>
              <Call phone={phone} />
              <Program need={need} label={action} />
            </section>
          ))}
        </>
      )}
      {service.kind === "job" ? (
        <section className={styles.career}>
          <h2>PA CareerLink® Philadelphia</h2>
          <p>{t("Call for help finding jobs, writing a résumé or practicing for an interview. CaseLink can’t book an appointment yet.")}</p>
          {/* https://pacareerlinkphl.org/contact-us/ */}
          <Call phone="833-750-5627" />
        </section>
      ) : (
        <Link className={styles.direct} href="/support/help#urgent">
          {t("Get help without an account")}
          <ArrowRight width={22} height={22} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
