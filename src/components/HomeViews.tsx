'use client';

import { useEffect, useState } from 'react';
import CompanyList from './CompanyList';
import HomeScreen, { type HomeRow } from './HomeScreen';

type View = 'home' | 'list';

/** שתי תצוגות לחברות שלי: מסך בית עם בתים ואייקונים, וטבלה שמשווה את ארבע ההערכות. הבחירה נזכרת בדפדפן. */
export default function HomeViews({ rows }: { rows: HomeRow[] }) {
  const [view, setView] = useState<View>('home');
  useEffect(() => {
    try {
      if (localStorage.getItem('mos-view') === 'list') setView('list');
    } catch {
      /* בלי אחסון מקומי נשארים במסך הבית */
    }
  }, []);
  const pick = (v: View) => {
    setView(v);
    try {
      localStorage.setItem('mos-view', v);
    } catch {
      /* לא קריטי */
    }
  };
  return (
    <>
      <div className="views-bar">
        <h2 className="list-title">החברות שלי</h2>
        <div className="segmented" role="radiogroup" aria-label="תצוגה">
          <button type="button" role="radio" aria-checked={view === 'home'} className={view === 'home' ? 'active' : ''} onClick={() => pick('home')}>בתים</button>
          <button type="button" role="radio" aria-checked={view === 'list'} className={view === 'list' ? 'active' : ''} onClick={() => pick('list')}>טבלת השוואה</button>
        </div>
      </div>
      {view === 'home' ? <HomeScreen rows={rows} /> : <CompanyList rows={rows} />}
    </>
  );
}
