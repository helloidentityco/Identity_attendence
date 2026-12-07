import type { Metadata } from 'next';
import { Poppins, JetBrains_Mono } from 'next/font/google';
import Providers from '@/components/Providers';
import './globals.css';

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-poppins',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Identity — Attendance & Payroll Management',
  description:
    'Identity Attendance, Work Schedule, Leave & Payroll Management System.',
  openGraph: {
    title: 'Identity — Attendance & Payroll Management',
    description:
      'Identity Attendance, Work Schedule, Leave & Payroll Management System.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Identity — Attendance & Payroll Management',
    description:
      'Identity Attendance, Work Schedule, Leave & Payroll Management System.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${poppins.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#F7F8FA] dark:bg-[#000000] text-[#000000] dark:text-white font-sans antialiased selection:bg-[#0023BC]/15 selection:text-[#0023BC] dark:selection:bg-[#B8F00F]/30 dark:selection:text-[#B8F00F] transition-colors duration-150"
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
