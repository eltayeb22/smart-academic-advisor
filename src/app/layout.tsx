import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "@/context/LanguageContext";
import { StudentProvider } from "@/context/StudentContext";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";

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
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500&family=Inter:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="flex min-h-screen flex-col bg-white text-[#111111] font-sans antialiased selection:bg-[#111111] selection:text-white">
        <LanguageProvider>
          <StudentProvider>
            <SiteHeader />
            <div className="flex-1">{children}</div>
            <SiteFooter />
          </StudentProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
