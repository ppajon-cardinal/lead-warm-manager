import type { Metadata } from "next";
import { Outfit, DM_Sans } from "next/font/google";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Lead Manager | Latincoming",
  description: "Prospección y calentamiento de agencias emisivas de Latincoming",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${outfit.variable} ${dmSans.variable}`}>
      <body
        className={`${outfit.variable} ${dmSans.variable} aurora min-h-screen font-sans text-ink antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
