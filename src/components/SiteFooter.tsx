"use client";

import Link from "next/link";
import Image from "next/image";
import { useLanguage } from "@/context/LanguageContext";

export default function SiteFooter() {
  const { t } = useLanguage();

  return (
    <footer className="border-t border-rule bg-paper">
      <div className="mx-auto max-w-6xl px-6 py-12">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <div className="flex items-center gap-3">
              <Image
                src="/daleel-mark.png"
                alt=""
                width={44}
                height={44}
                className="h-11 w-11 rounded-xl bg-white object-contain"
              />
              <span className="text-xl font-semibold tracking-tight text-ink">{t.common.brandFull}</span>
            </div>
            <p className="mt-4 max-w-sm text-sm leading-7 text-muted">{t.footer.description}</p>
          </div>

          <div className="md:col-span-3">
            <h3 className="text-sm font-bold text-ink">{t.footer.pagesTitle}</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-muted">
              <li>
                <Link href="/" className="hover:text-ink">
                  {t.footer.home}
                </Link>
              </li>
              <li>
                <Link href="/transcript" className="hover:text-ink">
                  {t.footer.transcript}
                </Link>
              </li>
              <li>
                <Link href="/advisor" className="hover:text-ink">
                  {t.footer.advisor}
                </Link>
              </li>
              <li>
                <Link href="/simulator" className="hover:text-ink">
                  {t.footer.simulator}
                </Link>
              </li>
              <li>
                <Link href="/catalog" className="hover:text-ink">
                  {t.footer.catalog}
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-ink">
                  {t.footer.login}
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-sm font-bold text-ink">{t.footer.privacyTitle}</h3>
            <p className="mt-4 text-sm leading-7 text-muted">{t.footer.privacyBody}</p>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-rule pt-6 text-xs text-muted sm:flex-row sm:items-center">
          <span>{t.footer.college}</span>
          <span className="font-mono">{t.footer.stack}</span>
        </div>
      </div>
    </footer>
  );
}
