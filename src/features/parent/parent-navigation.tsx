"use client";
import { useParentLocale } from "./parent-locale";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import styles from "./parent.module.css";

const primaryLinks = [
  { href: "/", label: "Get support" },
  { href: "/my-support", label: "My support" },
];

export function ParentNavigation({ signedIn }: { signedIn: boolean }) {
  const { t, locale, provided, chooseLocale } = useParentLocale();
  const alternative = locale === "en" ? "es" : "en";
  const pathname = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  const links = signedIn
    ? [...primaryLinks, { href: "/family-profile", label: "Family information" }, { href: "/support/help", label: "Help" }]
    : [...primaryLinks, { href: "/support/help#urgent", label: "Urgent help" }];
  const active = (href: string) =>
    pathname === href.split("#")[0] ||
    (href === "/" && pathname === "/get-support") ||
    (href === "/my-support" && /^\/support\/[a-f0-9-]{36}$/i.test(pathname));
  const accountPath = signedIn ? "/account" : "/sign-in";
  const closeMenu = () => menu.current?.removeAttribute("open");
  return (
    <>
      {provided && (
        <button type="button" className={styles.language} lang={alternative} onClick={() => chooseLocale(alternative)}>
          {alternative === "es" ? "Español" : "English"}
        </button>
      )}
      <nav className={styles.navigation} aria-label={t("Main navigation")}>
        {links.map((link) => (
          <Link
            key={link.href}
            className={styles.navLink}
            href={link.href}
            aria-current={active(link.href) ? "page" : undefined}
          >
            {t(link.label)}
          </Link>
        ))}
        <Link
          className={styles.navAccount}
          href={accountPath}
          aria-current={pathname === accountPath ? "page" : undefined}
        >
          {signedIn ? t("Your account") : t("Sign in")}
        </Link>
      </nav>
      <details ref={menu} className={styles.mobileNav}>
        <summary>{t("Menu")}</summary>
        <nav aria-label={t("Mobile navigation")}>
          {links.map((link) => (
            <Link
              key={link.href}
              className={styles.navLink}
              href={link.href}
              aria-current={active(link.href) ? "page" : undefined}
              onClick={closeMenu}
            >
              {t(link.label)}
            </Link>
          ))}
          <Link
            className={styles.navLink}
            href={accountPath}
            aria-current={pathname === accountPath ? "page" : undefined}
            onClick={closeMenu}
          >
            {signedIn ? t("Your account") : t("Sign in")}
          </Link>
        </nav>
      </details>
    </>
  );
}
