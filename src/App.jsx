import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/layout/Layout';
import ScrollToTop from './components/layout/ScrollToTop';
import AnalyticsRouteListener from './components/layout/AnalyticsRouteListener';
import ErrorBoundary from './components/ErrorBoundary';
import Landing from './pages/Landing';
import { AskProvider } from './components/ask/AskProvider';
import ToastContainer from './components/common/Toast';
import { AuthProvider } from './context/AuthContext';
import { initOfficialBracket } from './utils/bracketInit';
import { WorkspaceProvider } from './workspaces/WorkspaceContext';
import WorkspaceGate from './workspaces/WorkspaceGate';
import RouteGate from './components/common/RouteGate';
import { WorkspaceId, WORKSPACES } from './workspaces/config';

const NcaamHome   = lazy(() => import('./pages/ncaam/NcaamHome'));
const NcaamGames  = lazy(() => import('./pages/ncaam/NcaamGames'));
const NcaamPicks  = lazy(() => import('./pages/ncaam/NcaamPicks'));
const NcaamGameMatchup = lazy(() => import('./pages/ncaam/NcaamGameMatchup'));
const Teams       = lazy(() => import('./pages/Teams'));
const TeamPage    = lazy(() => import('./components/team/TeamPage'));
const Insights    = lazy(() => import('./pages/Insights'));
const NewsFeed    = lazy(() => import('./pages/NewsFeed'));
const Alerts      = lazy(() => import('./pages/Alerts'));
const SharePage   = lazy(() => import('./pages/SharePage'));
const Settings    = lazy(() => import('./pages/Settings'));
const Privacy     = lazy(() => import('./pages/Privacy'));
const Record      = lazy(() => import('./pages/Record'));
const Slip        = lazy(() => import('./pages/Slip'));
const MyRecord    = lazy(() => import('./pages/MyRecord'));
const MaxHeat     = lazy(() => import('./pages/MaxHeat'));
const BoxOfficeSpecial = lazy(() => import('./pages/BoxOfficeSpecial'));
const DoomsdayEdition  = lazy(() => import('./pages/BoxOfficeSpecial').then((m) => ({ default: m.DoomsdayEdition })));
const ClausEdition     = lazy(() => import('./pages/BoxOfficeSpecial').then((m) => ({ default: m.ClausEdition })));
const Terms       = lazy(() => import('./pages/Terms'));
const Contact     = lazy(() => import('./pages/Contact'));
const Dashboard   = lazy(() => import('./pages/Dashboard'));
const SocialQueue = lazy(() => import('./pages/SocialQueue'));
const PicksEngine = lazy(() => import('./pages/PicksEngine'));

const MlbHome       = lazy(() => import('./pages/mlb/MlbHome'));
const MlbGames      = lazy(() => import('./pages/mlb/MlbGames'));
const MlbTeams      = lazy(() => import('./pages/mlb/MlbTeams'));
const MlbTeamDetail = lazy(() => import('./pages/mlb/MlbTeamDetail'));
const MlbNewsFeed   = lazy(() => import('./pages/mlb/MlbNewsFeed'));
const MlbPicks        = lazy(() => import('./pages/mlb/MlbPicks'));
const MlbSeasonModel  = lazy(() => import('./pages/mlb/MlbSeasonModel'));
const MlbCompare      = lazy(() => import('./pages/mlb/MlbCompare'));

const NbaHome       = lazy(() => import('./pages/nba/NbaHome'));
const NbaGames      = lazy(() => import('./pages/nba/NbaGames'));
const NbaGameMatchup = lazy(() => import('./pages/nba/NbaGameMatchup'));
const NbaTeams      = lazy(() => import('./pages/nba/NbaTeams'));
const NbaTeamDetail = lazy(() => import('./pages/nba/NbaTeamDetail'));
const NbaNewsFeed   = lazy(() => import('./pages/nba/NbaNewsFeed'));
const NbaPicks      = lazy(() => import('./pages/nba/NbaPicks'));
const NbaSeasonIntel = lazy(() => import('./pages/nba/NbaSeasonIntel'));
const NbaBracketology = lazy(() => import('./pages/nba/NbaBracketology'));

const NflHome        = lazy(() => import('./pages/nfl/NflHome'));
const NflGames       = lazy(() => import('./pages/nfl/NflGames'));
const NflTeams       = lazy(() => import('./pages/nfl/NflTeams'));
const NflTeamDetail  = lazy(() => import('./pages/nfl/NflTeamDetail'));
const NflGameMatchup = lazy(() => import('./pages/nfl/NflGameMatchup'));
const NflNewsFeed    = lazy(() => import('./pages/nfl/NflNewsFeed'));
const NflPicks       = lazy(() => import('./pages/nfl/NflPicks'));
const NflSeasonModel = lazy(() => import('./pages/nfl/NflSeasonModel'));
const NflAsk         = lazy(() => import('./pages/nfl/NflAsk'));

const AuthCallback = lazy(() => import('./pages/AuthCallback'));

const RenderMlbDaily = lazy(() => import('./pages/RenderMlbDaily'));
const RenderNbaDaily = lazy(() => import('./pages/RenderNbaDaily'));
const RenderNflDaily = lazy(() => import('./pages/RenderNflDaily'));
const CollegeBasketballPicksToday = lazy(() => import('./pages/CollegeBasketballPicksToday'));
const MarchMadnessHub = lazy(() => import('./pages/MarchMadnessHub'));
const Bracketology = lazy(() => import('./pages/Bracketology'));
const Friends = lazy(() => import('./pages/Friends'));
const Join = lazy(() => import('./pages/Join'));

/**
 * LegacyRedirect — redirects old root NCAAM paths to /ncaam/...
 * Preserves search params and hash.
 */
function LegacyRedirect({ to }) {
  return <Navigate to={to} replace />;
}

export default function App() {
  useEffect(() => { initOfficialBracket(); }, []);

  return (
    <AuthProvider>
      <BrowserRouter>
        <ScrollToTop />
        <AnalyticsRouteListener />
        <ToastContainer />
        <ErrorBoundary>
          <WorkspaceProvider>
           <AskProvider>
            <Suspense fallback={null}>
              <Routes>
                <Route path="/" element={<Layout />}>
                  {/* ══ Root homepage — brand landing page ══ */}
                  <Route index element={<Landing />} />

                  {/* ══ NCAAM routes (canonical: /ncaam/...) ══ */}
                  <Route path="ncaam">
                    <Route index element={<NcaamHome />} />
                    <Route path="teams" element={<Teams />} />
                    <Route path="teams/:slug" element={<TeamPage />} />
                    {/* Signed out, these three preview and then ask for an email, the same as the NFL pages. */}
                    <Route path="games" element={<RouteGate><NcaamGames /></RouteGate>} />
                    <Route path="insights" element={<RouteGate><NcaamPicks /></RouteGate>} />
                    {/* Rankings, title odds and against-the-spread leaders: the page that used to be Odds Insights. */}
                    <Route path="trends" element={<Insights />} />
                    <Route path="odds-insights" element={<Navigate to="/ncaam/insights" replace />} />
                    <Route path="news" element={<NewsFeed />} />
                    <Route path="alerts" element={<Alerts />} />
                    <Route path="bracketology" element={<Bracketology />} />
                    <Route path="friends" element={<Friends />} />
                    <Route path="join" element={<Join />} />
                    <Route path="games/:matchupSlug" element={<RouteGate><NcaamGameMatchup /></RouteGate>} />
                    <Route path="college-basketball-picks-today" element={<CollegeBasketballPicksToday />} />
                    <Route path="march-madness-betting-intelligence" element={<MarchMadnessHub />} />
                    <Route path="dashboard" element={<Navigate to="/dashboard" replace />} />
                    <Route path="settings" element={<Navigate to="/settings" replace />} />
                  </Route>

                  {/* ══ Legacy root NCAAM redirects → /ncaam/... ══ */}
                  <Route path="teams" element={<LegacyRedirect to="/ncaam/teams" />} />
                  <Route path="teams/:slug" element={<LegacyRedirect to="/ncaam/teams" />} />
                  <Route path="games" element={<LegacyRedirect to="/ncaam/games" />} />
                  <Route path="insights" element={<LegacyRedirect to="/ncaam/insights" />} />
                  <Route path="odds-insights" element={<LegacyRedirect to="/ncaam/insights" />} />
                  <Route path="news" element={<LegacyRedirect to="/ncaam/news" />} />
                  <Route path="alerts" element={<LegacyRedirect to="/ncaam/alerts" />} />
                  <Route path="bracketology" element={<LegacyRedirect to="/ncaam/bracketology" />} />
                  <Route path="friends" element={<LegacyRedirect to="/ncaam/friends" />} />
                  <Route path="join" element={<LegacyRedirect to="/ncaam/join" />} />
                  <Route path="games/:matchupSlug" element={<LegacyRedirect to="/ncaam/games" />} />
                  <Route path="college-basketball-picks-today" element={<LegacyRedirect to="/ncaam/college-basketball-picks-today" />} />
                  <Route path="march-madness-betting-intelligence" element={<LegacyRedirect to="/ncaam/march-madness-betting-intelligence" />} />

                  {/* ══ MLB routes (public workspace, non-home preview-gated for guests) ══ */}
                  <Route path="mlb" element={<WorkspaceGate workspaceId={WorkspaceId.MLB} />}>
                    <Route index element={<MlbHome />} />
                    <Route path="games" element={<RouteGate><MlbGames /></RouteGate>} />
                    <Route path="teams" element={<RouteGate><MlbTeams /></RouteGate>} />
                    <Route path="teams/:slug" element={<RouteGate><MlbTeamDetail /></RouteGate>} />
                    <Route path="news" element={<RouteGate><MlbNewsFeed /></RouteGate>} />
                    <Route path="insights" element={<RouteGate><MlbPicks /></RouteGate>} />
                    <Route path="season-model" element={<RouteGate><MlbSeasonModel /></RouteGate>} />
                    <Route path="compare" element={<RouteGate><MlbCompare /></RouteGate>} />
                    <Route path="dashboard" element={<Navigate to="/dashboard" replace />} />
                    <Route path="settings" element={<Navigate to="/settings" replace />} />
                  </Route>

                  {/* ══ NBA routes (public workspace, non-home preview-gated for guests) ══ */}
                  <Route path="nba" element={<WorkspaceGate workspaceId={WorkspaceId.NBA} />}>
                    <Route index element={<NbaHome />} />
                    <Route path="games" element={<RouteGate><NbaGames /></RouteGate>} />
                    <Route path="games/:matchup" element={<RouteGate><NbaGameMatchup /></RouteGate>} />
                    <Route path="teams" element={<RouteGate><NbaTeams /></RouteGate>} />
                    <Route path="teams/:slug" element={<RouteGate><NbaTeamDetail /></RouteGate>} />
                    <Route path="news" element={<RouteGate><NbaNewsFeed /></RouteGate>} />
                    <Route path="insights" element={<RouteGate><NbaPicks /></RouteGate>} />
                    <Route path="season-intel" element={<RouteGate><NbaSeasonIntel /></RouteGate>} />
                    {/* Out of the playoffs an old link to the bracket lands on the NBA home. */}
                    <Route
                      path="bracketology"
                      element={WORKSPACES[WorkspaceId.NBA].capabilities.bracketology
                        ? <RouteGate><NbaBracketology /></RouteGate>
                        : <Navigate to="/nba" replace />}
                    />
                    <Route path="dashboard" element={<Navigate to="/dashboard" replace />} />
                    <Route path="settings" element={<Navigate to="/settings" replace />} />
                  </Route>

                  {/* ══ NFL routes (public workspace, non-home preview-gated for guests) ══ */}
                  <Route path="nfl" element={<WorkspaceGate workspaceId={WorkspaceId.NFL} />}>
                    <Route index element={<NflHome />} />
                    <Route path="games" element={<RouteGate><NflGames /></RouteGate>} />
                    <Route path="games/:matchup" element={<RouteGate><NflGameMatchup /></RouteGate>} />
                    <Route path="teams" element={<RouteGate><NflTeams /></RouteGate>} />
                    <Route path="teams/:slug" element={<RouteGate><NflTeamDetail /></RouteGate>} />
                    <Route path="news" element={<RouteGate><NflNewsFeed /></RouteGate>} />
                    <Route path="insights" element={<RouteGate><NflPicks /></RouteGate>} />
                    <Route path="ask" element={<NflAsk />} />
                    <Route path="season-model" element={<RouteGate><NflSeasonModel /></RouteGate>} />
                    <Route path="season-intel" element={<Navigate to="/nfl/season-model" replace />} />
                    <Route path="dashboard" element={<Navigate to="/dashboard" replace />} />
                    <Route path="settings" element={<Navigate to="/settings" replace />} />
                  </Route>

                  {/* ══ Auth callback for magic-link sign-up ══ */}
                  <Route path="auth/callback" element={<AuthCallback />} />

                  {/* ══ Global / shared routes (no sport prefix) ══ */}
                  <Route path="settings" element={<Settings />} />
                  <Route path="dashboard" element={<Dashboard />} />
                  <Route path="dashboard/social" element={<SocialQueue />} />
                  <Route path="dashboard/engine" element={<PicksEngine />} />
                  <Route path="record" element={<Record />} />
                  <Route path="slip" element={<Slip />} />
                  <Route path="my-record" element={<MyRecord />} />
                  <Route path="max-heat" element={<MaxHeat />} />
                  <Route path="doom" element={<DoomsdayEdition />} />
                  <Route path="claus" element={<ClausEdition />} />
                  <Route path="boxofficespecial" element={<BoxOfficeSpecial />} />
                  <Route path="boxofficespecial/:slug" element={<BoxOfficeSpecial />} />
                  <Route path="ask" element={<NflAsk />} />
                  <Route path="privacy" element={<Privacy />} />
                  <Route path="terms" element={<Terms />} />
                  <Route path="contact" element={<Contact />} />
                </Route>
                <Route path="share/:id" element={<SharePage />} />
                {/* Hidden render page — headless browser screenshot target for autopost */}
                <Route path="render/mlb-daily" element={<RenderMlbDaily />} />
                <Route path="render/nba-daily" element={<RenderNbaDaily />} />
                <Route path="render/nfl-daily" element={<RenderNflDaily />} />
              </Routes>
            </Suspense>
           </AskProvider>
          </WorkspaceProvider>
        </ErrorBoundary>
      </BrowserRouter>
    </AuthProvider>
  );
}
