"use client";
import type { SupportRequest } from "@/lib/parent/domain";
import type { ParentPartner } from "@/lib/parent/partner-directory";
import { useParentResource } from "./use-parent-resource";
import { useParentLocale } from "./parent-locale";
import styles from "./parent.module.css";

export function SupportPartners({ request }: { request: SupportRequest }) {
  const { t: parentText, locale } = useParentLocale();
  const localized = request.intake.needs.length > 0 && request.intake.needs.every(need => need === "food_now" || need.startsWith("snap_") || need.startsWith("wic_"));
  const t = (copy: string) => localized ? parentText(copy) : copy;
  const { data, error, loading, reload } = useParentResource<{
    partners: ParentPartner[];
  }>("/partners");
  const partners =
    data?.partners
      ?.filter((partner) =>
        partner.programIds.some((id) =>
          request.mandate.recipientIds.includes(id),
        ),
      )
      .filter(
        (partner, index, all) =>
          all.findIndex(
            (other) => other.officialUrl === partner.officialUrl,
          ) === index,
      ) ?? [];
  if (loading)
    return (
      <p lang={localized ? locale : "en"} className={styles.hint} role="status">{t("Checking program contacts…")}</p>
    );
  if (error)
    return (
      <div lang={localized ? locale : "en"} className={styles.notice}>
        <div>
          <p>
            {t("We couldn’t load the program contacts.")}
          </p>
          <button className={styles.quiet} onClick={reload}>
            {t("Try again")}
          </button>
        </div>
      </div>
    );
  if (!partners.length) return null;
  return (
    <section lang={localized ? locale : "en"} className={styles.surface}>
      <h2>{t("Program contacts")}</h2>
      <p>{t("Listing a program here doesn't send it your information.")}</p>
      <ul className={styles.resourceList}>
        {partners.map((partner) => (
          <li key={partner.legacyResourceId}>
            <h3 lang="">
              <a className={styles.textLink} href={partner.officialUrl}>
                {partner.name}
              </a>
            </h3>
          </li>
        ))}
      </ul>
    </section>
  );
}
