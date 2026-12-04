"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Moon, Sun, X } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { useStudent } from "@/context/StudentContext";
import { useTheme } from "@/context/ThemeContext";

export default function SiteHeader() {
  const pathname = usePathname();
  const { lang, setLang, t } = useLanguage();
  const { health, apiError, user, logout } = useStudent();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);

  const navLinks = [
    { href: "/", label: t.nav.home },
    { href: "/transcript", label: t.nav.transcript },
    { href: "/advisor", label: t.nav.advisor },
    { href: "/simulator", label: t.nav.simulator },
    { href: "/catalog", label: t.nav.catalog },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
        {/* Brand */}
        <Link href="/" className="flex shrink-0 items-center gap-3 text-ink">
          <span className="flex h-7 w-7 items-center justify-center bg-ink text-xs font-bold tracking-tight text-on-ink">
            SA
          </span>
          <span className="text-sm font-bold tracking-tight">{t.common.brand}</span>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-6 lg:flex">
          {navLinks.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative py-5 text-sm transition-colors ${
                  active
                    ? "font-bold text-ink after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-ink"
                    : "font-medium text-muted hover:text-ink"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right Controls: Language Toggle + Auth + Status + Mobile Toggle */}
        <div className="flex items-center gap-4">
          {/* Clean AR | EN text toggle (no pill) */}
          <div
            className="flex items-center gap-1.5 font-mono text-xs"
            role="group"
            aria-label="Language"
          >
            <button
              type="button"
              onClick={() => setLang("ar")}
              className={`px-0.5 transition-colors ${
                lang === "ar" ? "font-bold text-ink underline underline-offset-4" : "text-muted hover:text-ink"
              }`}
            >
              AR
            </button>
            <span className="text-rule">|</span>
            <button
              type="button"
              onClick={() => setLang("en")}
              className={`px-0.5 transition-colors ${
                lang === "en" ? "font-bold text-ink underline underline-offset-4" : "text-muted hover:text-ink"
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="p-1.5 text-muted transition-colors hover:text-ink"
            aria-label={theme === "dark" ? t.common.lightMode : t.common.darkMode}
            aria-pressed={theme === "dark"}
            title={theme === "dark" ? t.common.lightMode : t.common.darkMode}
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <span className="hidden h-4 w-px bg-rule sm:inline-block" />

          {/* Auth Controls (Desktop) */}
          <div className="hidden items-center gap-3 text-xs sm:flex">
            {user ? (
              <>
                <Link
                  href="/login"
                  className="max-w-[140px] truncate font-semibold text-ink hover:text-cobalt"
                  title={user.email}
                >
                  {user.full_name || user.email}
                </Link>
                <button
                  type="button"
                  onClick={logout}
                  className="text-muted transition-colors hover:text-ink"
                >
                  {t.nav.logout}
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className={`font-semibold transition-colors ${
                  pathname === "/login"
                    ? "text-cobalt underline underline-offset-4"
                    : "text-ink hover:text-cobalt"
                }`}
              >
                {t.nav.login}
              </Link>
            )}
          </div>

          {/* Minimal Status Text */}
          <div className="hidden items-center gap-2 border-s border-rule ps-4 text-xs text-muted xl:flex">
            <span
              className={`h-1.5 w-1.5 ${
                health ? "bg-success" : apiError ? "bg-danger" : "bg-muted"
              }`}
            />
            <span>
              {health
                ? t.common.connected
                : apiError
                  ? t.common.disconnected
                  : t.common.connecting}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="p-1.5 text-ink lg:hidden"
            aria-label={t.nav.menu}
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Nav */}
      {menuOpen && (
        <div className="border-t border-rule bg-surface px-6 py-4 lg:hidden">
          <nav className="flex flex-col divide-y divide-rule">
            {navLinks.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className={`py-3 text-sm ${
                    active ? "font-bold text-ink" : "font-medium text-muted"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="flex items-center justify-between py-3 text-sm">
              {user ? (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMenuOpen(false)}
                    className="font-semibold text-ink"
                  >
                    {user.full_name || user.email}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      setMenuOpen(false);
                    }}
                    className="text-xs font-medium text-muted hover:text-ink"
                  >
                    {t.nav.logout}
                  </button>
                </>
              ) : (
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className="font-semibold text-cobalt"
                >
                  {t.nav.login}
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
