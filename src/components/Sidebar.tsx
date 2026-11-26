import Link from 'next/link';
import CompanySearch from './CompanySearch';
import RunsLink from './RunsLink';

/** סרגל עליון קבוע ושקוף למחצה, כמו באתר של Apple: שם האתר, חיפוש חברה, וחזרה לבית. רשימת החברות עצמה נמצאת במסך הבית. */
export default function Sidebar() {
  return (
    <header className="topnav">
      <div className="topnav-in">
        <Link href="/" className="brand">
          <i aria-hidden />
          מרווח ביטחון
        </Link>
        <div className="topnav-search">
          <CompanySearch compact />
        </div>
        <RunsLink />
        <Link href="/" className="topnav-link">החברות שלי</Link>
      </div>
    </header>
  );
}
