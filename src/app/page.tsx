"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useStudent } from "@/context/StudentContext";

export default function LandingPage() {
  const { dir, t } = useLanguage();
  const { health, student } = useStudent();
  const totalCourses = health?.courses_loaded ?? 58;
  const gradCredits = health?.total_graduation_credits ?? 140;
  const ForwardArrow = dir === "rtl" ? ArrowLeft : ArrowRight;

  return (
    <main className="bg-surface text-ink">
      {/* Hero Section */}
      <section className="mx-auto max-w-6xl px-6 py-20 md:py-28">
        <div className="grid grid-cols-1 items-start gap-14 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h1 className="text-4xl font-extrabold leading-[1.2] tracking-tight text-ink sm:text-5xl md:text-[54px]">
              {t.landing.heroTitle}
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-8 text-muted md:text-lg">
              {t.landing.heroSubtitle}
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-4">
              <Link
                href="/transcript"
                className="inline-flex items-center gap-2 bg-ink px-6 py-3 text-sm font-semibold text-on-ink transition-colors hover:bg-ink/90"
              >
                {t.landing.ctaTranscript}
                <ForwardArrow className="h-4 w-4" />
              </Link>
              <Link
                href="/advisor"
                className="inline-flex items-center gap-2 border border-ink px-6 py-3 text-sm font-semibold text-ink transition-colors hover:bg-paper"
              >
                {t.landing.ctaAdvisor}
              </Link>
            </div>
          </div>

          {/* Architectural Reference Ledger */}
          <div className="rounded-xl border border-rule bg-paper p-7 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-rule pb-4">
              <span className="text-sm font-bold text-ink">{t.landing.ledgerTitle}</span>
              <span className="font-mono text-xs text-muted">{t.landing.ledgerCode}</span>
            </div>

            <dl className="mt-4 divide-y divide-rule text-sm">
              <div className="flex items-center justify-between py-3">
                <dt className="text-muted">{t.landing.gradCreditsLabel}</dt>
                <dd className="font-mono font-medium tabular-nums text-ink">
                  {gradCredits} {t.common.credits}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-muted">{t.landing.normalLoadLabel}</dt>
                <dd className="font-mono font-medium tabular-nums text-ink">
                  {t.landing.normalLoadValue}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-muted">{t.landing.probationMaxLabel}</dt>
                <dd className="font-mono font-medium tabular-nums text-ink">
                  {t.landing.probationMaxValue}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-muted">{t.landing.honorsLoadLabel}</dt>
                <dd className="font-mono font-medium tabular-nums text-ink">
                  {t.landing.honorsLoadValue}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-muted">{t.landing.honorsRuleLabel}</dt>
                <dd className="font-mono font-medium tabular-nums text-ink">
                  {t.landing.honorsRuleValue}
                </dd>
              </div>
              <div className="flex items-center justify-between pt-3">
                <dt className="text-muted">{t.landing.currentRecordLabel}</dt>
                <dd className="font-mono font-medium tabular-nums text-cobalt">
                  {student.completed_courses.length > 0
                    ? `${student.total_completed_credits} ${t.common.credits} · ${student.current_gpa.toFixed(4)}`
                    : t.landing.readyToEnter}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* Metrics Strip */}
      <section className="border-y border-rule bg-paper">
        <div
          className={`mx-auto grid max-w-6xl grid-cols-2 divide-y divide-rule px-6 md:grid-cols-4 md:divide-x md:divide-y-0 ${
            dir === "rtl" ? "md:divide-x-reverse" : ""
          }`}
        >
          <div className="py-8 md:pe-8">
            <div className="font-mono text-3xl font-semibold tabular-nums text-ink">
              {gradCredits}
            </div>
            <div className="mt-1.5 text-sm text-muted">{t.landing.metricsGradCredits}</div>
          </div>
          <div className="py-8 md:px-8">
            <div className="font-mono text-3xl font-semibold tabular-nums text-ink">
              {totalCourses}
            </div>
            <div className="mt-1.5 text-sm text-muted">{t.landing.metricsCourses}</div>
          </div>
          <div className="py-8 md:px-8">
            <div className="font-mono text-3xl font-semibold tabular-nums text-ink">4.000</div>
            <div className="mt-1.5 text-sm text-muted">{t.landing.metricsScale}</div>
          </div>
          <div className="py-8 md:ps-8">
            <div className="font-mono text-3xl font-semibold tabular-nums text-ink">100%</div>
            <div className="mt-1.5 text-sm text-muted">{t.landing.metricsDeterministic}</div>
          </div>
        </div>
      </section>

      {/* Dedicated Pages Directory */}
      <section className="mx-auto max-w-6xl px-6 py-20 md:py-24">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-extrabold tracking-tight text-ink md:text-3xl">
            {t.landing.sectionsTitle}
          </h2>
          <p className="mt-3 text-base leading-7 text-muted">{t.landing.sectionsSubtitle}</p>
        </div>

        <div className="mt-12 divide-y divide-rule border-t border-rule">
          {t.landing.sections.map((item) => (
            <div
              key={item.href}
              className="grid grid-cols-1 items-baseline gap-4 py-8 md:grid-cols-12 md:gap-8"
            >
              <div className="font-mono text-sm text-muted md:col-span-1">{item.index}</div>
              <div className="md:col-span-3">
                <h3 className="text-lg font-bold text-ink">{item.title}</h3>
              </div>
              <div className="md:col-span-6">
                <p className="text-sm leading-7 text-muted">{item.summary}</p>
              </div>
              <div className="md:col-span-2 md:text-end">
                <Link
                  href={item.href}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-cobalt hover:underline"
                >
                  {item.action}
                  <ForwardArrow className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* How It Works */}
      <section className="border-t border-rule bg-paper">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <h2 className="text-2xl font-extrabold tracking-tight text-ink md:text-3xl">
            {t.landing.howTitle}
          </h2>
          <div className="mt-12 grid grid-cols-1 gap-10 md:grid-cols-3">
            {t.landing.steps.map((item) => (
              <div key={item.step} className="border-t border-ink pt-5">
                <div className="font-mono text-xs text-muted">0{item.step}</div>
                <h3 className="mt-3 text-base font-bold text-ink">{item.title}</h3>
                <p className="mt-2.5 text-sm leading-7 text-muted">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final Call to Action */}
      <section className="border-t border-rule bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-6 py-16 md:flex-row md:items-center">
          <div>
            <h2 className="text-2xl font-extrabold text-ink">{t.landing.finalTitle}</h2>
            <p className="mt-2 text-sm text-muted">{t.landing.finalSubtitle}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/transcript"
              className="inline-flex items-center gap-2 bg-ink px-6 py-3 text-sm font-semibold text-on-ink transition-colors hover:bg-ink/90"
            >
              {t.landing.finalTranscript}
              <ForwardArrow className="h-4 w-4" />
            </Link>
            <Link
              href="/catalog"
              className="inline-flex items-center gap-2 border border-rule px-6 py-3 text-sm font-semibold text-ink transition-colors hover:border-ink"
            >
              {t.landing.finalCatalog}
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
