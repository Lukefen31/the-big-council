import { useEffect } from 'react';
import { BrowserRouter, HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { ConnectPage } from './pages/ConnectPage';
import { ObservatoryPage } from './pages/ObservatoryPage';
import { LibraryPage } from './pages/LibraryPage';
import { MegaCouncilPage } from './pages/MegaCouncilPage';
import { EvolutionPage } from './pages/EvolutionPage';
import { DevelopersPage } from './pages/DevelopersPage';
import { EnterprisePage } from './pages/EnterprisePage';
import { ResearchPage } from './pages/ResearchPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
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
          <Route path="/evolution" element={<EvolutionPage />} />
          <Route path="/developers" element={<DevelopersPage />} />
          <Route path="/enterprise" element={<EnterprisePage />} />
          <Route path="/research" element={<ResearchPage />} />
          <Route path="*" element={<HomePage />} />
        </Routes>
      </Layout>
    </Router>
  );
}
