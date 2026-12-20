"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

// Icônes reprises de la maquette (traits simples, pas d'émoji).
const TABS = [
  { href: "/", key: "ceSoir", icon: <path d="M3 11 12 4l9 7v9H3z" /> },
  { href: "/planning", key: "planning", icon: <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" /> },
  {
    href: "/enfants",
    key: "enfants",
    icon: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-9 16-9 16 0z" />
      </>
    ),
  },
  { href: "/argent", key: "argent", icon: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" /> },
  { href: "/aide", key: "aide", icon: <path d="M4 5h16v11H11l-5 4v-4H4zM8 9h8M8 12h5" /> },
] as const;

export function Tabs() {
  const t = useTranslations("nav");
  const path = usePathname();
  return (
    <nav className="tabs" aria-label={t("menu")}>
      {TABS.map((tab) => {
        const active = tab.href === "/" ? path === "/" : path.startsWith(tab.href);
        return (
          <Link key={tab.href} href={tab.href} aria-current={active ? "page" : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {tab.icon}
            </svg>
            {t(tab.key)}
          </Link>
        );
      })}
    </nav>
  );
}
