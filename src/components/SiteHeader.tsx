"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Languages, LogIn, LogOut, Menu, Moon, Sun, X } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { useStudent } from "@/context/StudentContext";
import { useTheme } from "@/context/ThemeContext";

export default function SiteHeader() {
  const pathname = usePathname();
  const { lang, setLang, toggleLang, t } = useLanguage();
  const { user, logout } = useStudent();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);

  const navLinks = [
    { href: "/", label: t.nav.home },
    { href: "/transcript", label: t.nav.transcript },
    { href: "/advisor", label: t.nav.advisor },
    { href: "/simulator", label: t.nav.simulator },
    { href: "/catalog", label: t.nav.catalog },
  ];

  const languageLabel = lang === "en" ? "التبديل إلى العربية" : "Switch to English";

  return (
    <header className="sticky top-3 z-40 mt-3 px-3 sm:px-5">
      <div className="mx-auto max-w-7xl">
        <div className="flex h-16 items-center justify-between gap-2 rounded-full border border-rule bg-surface/90 px-2.5 shadow-[0_8px_30px_rgb(0_0_0/0.12)] backdrop-blur-xl sm:px-4">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2.5 rounded-full text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cobalt"
            aria-label={t.common.brand}
          >
            <Image
              src="/daleel-mark.png"
              alt=""
              width={40}
              height={40}
              priority
              className="h-10 w-10 rounded-full bg-white object-contain ring-1 ring-rule"
            />
            <span className="hidden text-xl font-semibold tracking-tight min-[420px]:inline">
              {t.common.brand}
            </span>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex">
            {navLinks.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
                    active
                      ? "bg-paper font-semibold text-ink"
                      : "font-medium text-muted hover:bg-paper hover:text-ink"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <div
              className="hidden items-center rounded-full border border-rule bg-paper p-1 sm:flex"
              role="group"
              aria-label={lang === "en" ? "Choose language" : "اختر اللغة"}
            >
              <button
                type="button"
                onClick={() => setLang("en")}
                aria-pressed={lang === "en"}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
                  lang === "en" ? "bg-ink text-on-ink" : "text-muted hover:text-ink"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang("ar")}
                aria-pressed={lang === "ar"}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
                  lang === "ar" ? "bg-ink text-on-ink" : "text-muted hover:text-ink"
                }`}
              >
                عربي
              </button>
            </div>

            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1 rounded-full border border-rule px-2.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt sm:hidden"
              aria-label={languageLabel}
              title={languageLabel}
            >
              <Languages className="h-4 w-4" />
              <span>{lang === "en" ? "عربي" : "EN"}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              aria-label={theme === "dark" ? t.common.lightMode : t.common.darkMode}
              aria-pressed={theme === "dark"}
              title={theme === "dark" ? t.common.lightMode : t.common.darkMode}
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="hidden items-center gap-2 md:flex">
              {user ? (
                <>
                  <Link
                    href="/login"
                    className="max-w-32 truncate rounded-full px-2 py-2 text-xs font-semibold text-ink transition-colors hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                    title={user.email}
                  >
                    {user.full_name || user.email}
                  </Link>
                  <button
                    type="button"
                    onClick={logout}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rule px-3 py-2 text-xs font-semibold text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {t.nav.logout}
                  </button>
                </>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-sm font-semibold text-on-ink transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                >
                  <LogIn className="h-4 w-4" />
                  {t.nav.login}
                </Link>
              )}
            </div>

            {!user && (
              <Link
                href="/login"
                className="inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-2 text-xs font-semibold text-on-ink transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt md:hidden"
              >
                <LogIn className="h-3.5 w-3.5" />
                {t.nav.login}
              </Link>
            )}

            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink transition-colors hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt lg:hidden"
              aria-label={t.nav.menu}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="mt-2 rounded-3xl border border-rule bg-surface/95 p-3 shadow-xl backdrop-blur-xl lg:hidden">
            <nav className="flex flex-col gap-1">
              {navLinks.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`rounded-xl px-4 py-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
                      active ? "bg-paper font-semibold text-ink" : "font-medium text-muted hover:bg-paper"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            {user && (
              <div className="mt-2 flex items-center justify-between gap-3 border-t border-rule px-3 pt-3 text-sm">
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className="truncate font-semibold text-ink"
                >
                  {user.full_name || user.email}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    setMenuOpen(false);
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {t.nav.logout}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
