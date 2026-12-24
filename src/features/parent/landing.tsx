"use client";
import { useParentLocale } from "./parent-locale";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "iconoir-react";
import styles from "./parent.module.css";
import { Drawing, services } from "./landing-services";
import home from "./landing.module.css";

export function UrgentHelp() {
  const { t, locale } = useParentLocale();
  return (
    <aside lang={locale} className={styles.urgent} aria-label={t("Help you can reach now")}>
      <div>
        <h2>{t("Need help today?")}</h2>
        <p>
          {t("You can contact these services directly. No CaseLink account needed.")}</p>
      </div>
      <div className={styles.urgentLinks}>
        <a href="https://www.phila.gov/food/">
          {t("Find food in Philadelphia")}{" "}
          <ArrowRight width={16} height={16} aria-hidden="true" />
        </a>
        <Link href="/support/help#urgent">
          {t("Utility shutoff help")}{" "}
          <ArrowRight width={16} height={16} aria-hidden="true" />
        </Link>
      </div>
    </aside>
  );
}

export function ParentLanding() {
  const { t, locale } = useParentLocale();
  return (
    <div lang={locale} className={home.landing}>
      <div className={home.greeting}>
        <div className={home.wrap}>
          <h1>{t("What do you need help with?")}</h1>
          <Image
            src="/marketing/caselink-parent-panorama.webp"
            width={2172}
            height={724}
            sizes="(max-width: 940px) 100vw, (max-width: 1600px) 66vw, 900px"
            preload
            alt={t("Illustration of a family unpacking groceries and a parent checking a bill on his phone at home.")}
          />
        </div>
      </div>
      <div className={`${home.wrap} ${home.tasks}`}>
        {services.map(({ id, title, kind }) => {
          const label = <>
            <Drawing kind={kind} />
            <span>{t(title)}</span>
            <ArrowRight width={25} height={25} aria-hidden="true" />
          </>;
          const href = `/get-support?need=${id}`;
          // A full document navigation applies the job page's frame policy.
          return kind === "job"
            ? <a className={home.task} data-kind={kind} key={id} href={href}>{label}</a>
            : <Link className={home.task} data-kind={kind} key={id} href={href} prefetch={false}>{label}</Link>;
        })}
      </div>
    </div>
  );
}
