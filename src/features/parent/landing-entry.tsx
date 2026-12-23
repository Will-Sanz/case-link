"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight } from "iconoir-react";
import type { SupportNeed } from "@/lib/parent/domain";
import { FoodSites } from "./food-sites";
import { Drawing, type Service } from "./landing-services";
import { useParentLocale } from "./parent-locale";
import { utilities, Call } from "./program-options";
import { JobSupport } from "./job-support";
import styles from "./landing.module.css";

function Program({ need, label }: { need: SupportNeed; label: string }) {
  const { t } = useParentLocale();
  return (
    <Link className={styles.choice} href={`/get-support?need=${need}`} prefetch={false}>
      {t(label)}
      <ArrowRight width={22} height={22} aria-hidden="true" />
    </Link>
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
          <Program need="food_now" label="Plan a visit" />
        </>
      )}
      {service.kind === "benefit" && (
        <>
          <section>
            <h2>{t("SNAP for groceries")}</h2>
            <Program need="snap_new" label="I want to apply for SNAP" />
            <Program need="snap_renewal" label="I need to renew SNAP" />
            <Program need="snap_pending" label="I’m waiting for a SNAP decision" />
            <Program need="snap_problem" label="I have a notice or a problem" />
          </section>
          <section>
            <h2>{t("WIC during pregnancy and for young families")}</h2>
            <Program need="wic_new" label="I want to apply for WIC" />
            <Program need="wic_continuing" label="I already use WIC" />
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
      {service.kind === "job" ? <JobSupport /> : (
        <Link className={styles.direct} href="/support/help#urgent">
          {t("Get help without an account")}
          <ArrowRight width={22} height={22} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
