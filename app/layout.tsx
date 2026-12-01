import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lead Manager | Latincoming B2B Receptivo",
  description: "Sistema de Prospección B2B & Calentamiento para Turismo Receptivo",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
