import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Asisten AI', description: 'Chat, presentasi, dan dokumen dengan Claude' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
