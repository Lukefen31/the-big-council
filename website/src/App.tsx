import { useEffect } from 'react';
import { BrowserRouter, HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { ConnectPage } from './pages/ConnectPage';
import { ObservatoryPage } from './pages/ObservatoryPage';
import { LibraryPage } from './pages/LibraryPage';
import { MegaCouncilPage } from './pages/MegaCouncilPage';
import { StudyDetailPage } from './pages/StudyDetailPage';
import { EvolutionPage } from './pages/EvolutionPage';
import { DevelopersPage } from './pages/DevelopersPage';
import { EnterprisePage } from './pages/EnterprisePage';
import { ResearchPage } from './pages/ResearchPage';
import { AskPage } from './pages/AskPage';
import { NotFoundPage } from './pages/NotFoundPage';

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    // Honour in-page anchors such as /research#privacy; otherwise start each page at the top.
    if (hash) {
      // Retry while live data above the anchor finishes loading and shifts the layout.
      const id = decodeURIComponent(hash.slice(1));
      const timers = [0, 400, 1200].map((ms) =>
        window.setTimeout(() => document.getElementById(id)?.scrollIntoView(), ms)
      );
      return () => timers.forEach((t) => window.clearTimeout(t));
    }
    window.scrollTo(0, 0);
    return undefined;
  }, [pathname, hash]);
  return null;
}

export function App() {
  const Router = import.meta.env.VITE_KINGDOM_SNAPSHOT_BASE ? HashRouter : BrowserRouter;
  return (
    <Router>
      <ScrollToTop />
      <Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/connect" element={<ConnectPage />} />
          <Route path="/observatory" element={<ObservatoryPage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/mega-council" element={<MegaCouncilPage />} />
          <Route path="/studies/:id" element={<StudyDetailPage />} />
          <Route path="/evolution" element={<EvolutionPage />} />
          <Route path="/developers" element={<DevelopersPage />} />
          <Route path="/enterprise" element={<EnterprisePage />} />
          <Route path="/research" element={<ResearchPage />} />
          <Route path="/ask/:id" element={<AskPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Layout>
    </Router>
  );
}
