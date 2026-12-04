import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "@/context/LanguageContext";
import { StudentProvider } from "@/context/StudentContext";
import { ThemeProvider } from "@/context/ThemeContext";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";

const themeScript = `
(function () {
  try {
    var stored = localStorage.getItem("smart_academic_advisor_theme_v1");
    var dark = stored === "dark" || (!stored && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  } catch (_) {}
})();
`;

export const metadata: Metadata = {
  title: "المرشد الأكاديمي الذكي — Smart Academic Advisor",
  description:
    "منصة إرشاد أكاديمي مبنية على لائحة الساعات المعتمدة الرسمية، تجمع بين الحسابات الدقيقة للمعدل التراكمي وشجرة المتطلبات السابقة والذكاء الاصطناعي.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500&family=Inter:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="flex min-h-screen flex-col bg-surface font-sans text-ink antialiased selection:bg-ink selection:text-on-ink">
        <ThemeProvider>
          <LanguageProvider>
            <StudentProvider>
              <SiteHeader />
              <div className="flex-1">{children}</div>
              <SiteFooter />
            </StudentProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
