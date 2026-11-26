import type { Metadata } from 'next';
import { Heebo, Inter, JetBrains_Mono } from 'next/font/google';
import Sidebar from '@/components/Sidebar';
import './globals.css';
import './terminal.css';
import './mono.css';
import './list.css';
import './apple.css';

const heebo = Heebo({ subsets: ['hebrew', 'latin'], variable: '--font-heebo', display: 'swap' });
// טקסט לטיני ב‑Inter, עברית ב‑Heebo, ומספרים בגופן ברוחב קבוע
const inter = Inter({ subsets: ['latin'], variable: '--font-text', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-num', display: 'swap' });

export const metadata: Metadata = {
  title: 'מרווח ביטחון',
  description: 'הערכות שווי: מהדוח, דרך תחזית ההנהלה, אל מה שהשוק מתמחר',
};

// סרגל הצד מציג את החברות ואת מרווח הביטחון העדכני שלהן, ולכן המעטפת נבנית בכל בקשה
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl" className={`${heebo.variable} ${inter.variable} ${mono.variable}`}>
      <body>
        <div className="shell">
          <Sidebar />
          <main className="container">{children}</main>
        </div>
      </body>
    </html>
  );
}
