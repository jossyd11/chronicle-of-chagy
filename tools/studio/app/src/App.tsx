import { useEffect, useState } from 'react';
import { Dashboard } from './pages/Dashboard';
import { Campaigns } from './pages/Campaigns';
import { Shots } from './pages/Shots';
import { Captures } from './pages/Captures';
import { BrandStudio } from './pages/BrandStudio';
import { Logo } from './pages/Logo';
import { Writing } from './pages/Writing';
import { Context } from './pages/Context';
import { Checklists } from './pages/Checklists';
import { Skills } from './pages/Skills';

const PAGES = {
  dashboard: ['Dashboard', Dashboard],
  campaigns: ['Campaigns', Campaigns],
  shots: ['Shots', Shots],
  captures: ['Captures', Captures],
  brand: ['Brand Asset Studio', BrandStudio],
  logo: ['Logo & marks', Logo],
  writing: ['Articles & copy', Writing],
  context: ['Context & assets', Context],
  checklists: ['Checklists', Checklists],
  skills: ['Skills & costs', Skills],
} as const;
type PageId = keyof typeof PAGES;

export function App() {
  const [page, setPage] = useState<PageId>(() => (location.hash.slice(1).split('/')[0] as PageId) in PAGES ? (location.hash.slice(1).split('/')[0] as PageId) : 'dashboard');
  useEffect(() => { const on = () => { const p = location.hash.slice(1).split('/')[0] as PageId; if (p in PAGES) setPage(p); }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  const [, Comp] = PAGES[page];
  return (
    <div className="shell">
      <nav>
        <div className="logo">CHAGY <span>STUDIO</span></div>
        {(Object.keys(PAGES) as PageId[]).map((k) => (
          <button key={k} className={k === page ? 'on' : ''} onClick={() => { location.hash = k; setPage(k); }}>{PAGES[k][0]}</button>
        ))}
        <p className="muted" style={{ fontSize: 12, padding: '18px 10px' }}>Everything here is made from the real game. No auto-posting: export packs and post by hand.</p>
      </nav>
      <main><Comp /></main>
    </div>
  );
}
