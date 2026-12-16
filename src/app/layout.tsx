import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { Outfit, JetBrains_Mono } from "next/font/google";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import {
  PageMotionShell,
  ProfileSheetProvider,
} from "@/components/MotionPrimitives";
import { getConfiguredDataSource } from "@/lib/data/repository";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: {
    default: "India Research Excellence Index | National Bibliometric Intelligence",
    template: "%s | India Research Excellence Index",
  },
  description:
    "Identify, analyze, and recognize high-performing researchers affiliated with Indian universities and research institutions.",
};

async function DynamicNavbar() {
  await connection();
  const activeSource =
    getConfiguredDataSource() === "scopus" ? "Scopus" : "OpenAlex";
  return <Navbar dataSource={activeSource} />;
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${outfit.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col text-[var(--text)]">
        <ProfileSheetProvider>
          <Suspense fallback={<Navbar dataSource="Scopus" />}>
            <DynamicNavbar />
          </Suspense>
          <PageMotionShell>{children}</PageMotionShell>
          <Suspense
            fallback={
              <footer className="border-t border-[var(--border)] py-8 text-center text-xs text-[var(--text2)]">
                Loading platform metadata...
              </footer>
            }
          >
            <Footer />
          </Suspense>
        </ProfileSheetProvider>
      </body>
    </html>
  );
}
