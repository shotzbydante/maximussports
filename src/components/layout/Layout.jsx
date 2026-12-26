import { Outlet, useLocation } from 'react-router-dom';
import TopNav from './TopNav';
import Sidebar from './Sidebar';
import Footer from './Footer';
import StickyGuestCTA from '../common/StickyGuestCTA';
import AskLauncher from '../ask/AskLauncher';
import WelcomeProSheet from '../account/WelcomeProSheet';
import { useAuth } from '../../context/AuthContext';
import { usePinnedTeamsSync } from '../../hooks/usePinnedTeamsSync';
import SlipDock from '../slip/SlipDock';
import CalledItBanner from '../slip/CalledItBanner';
import { useSlipSync } from '../../features/slip/useSlip';
import styles from './Layout.module.css';

/** Public-facing routes that use the dark theme for guests. */
const PUBLIC_DARK_ROUTES = new Set(['/settings', '/privacy', '/terms', '/contact']);

/** Dark campaign pages that paint edge to edge, over the padding of `.main`. */
const isEdgeToEdge = (path) => ['/claus', '/max-heat', '/doom', '/boxofficespecial'].includes(path) || path.startsWith('/boxofficespecial/');

export default function Layout() {
  const { user } = useAuth();
  // Sync pinned teams between localStorage and server when authenticated.
  // No-op for anonymous users; never blocks rendering.
  usePinnedTeamsSync(user);
  // Keep the bet slip with the account, across devices and sports.
  useSlipSync();

  // Guests on the root route get the standalone marketing landing page,
  // which renders its own header and footer — skip the app chrome.
  const { pathname } = useLocation();
  if (!user && pathname === '/') {
    return (
      <div className={styles.root}>
        <Outlet />
        <SlipDock />
        <AskLauncher />
      </div>
    );
  }

  // Guests see the public pages (sign-in, privacy, terms, contact) in the dark theme.
  const path = pathname.replace(/\/$/, '') || '/';
  const isDarkPage = !user && PUBLIC_DARK_ROUTES.has(path);
  const edgeToEdge = isEdgeToEdge(path);

  return (
    <div className={styles.root}>
      <TopNav />
      <div className={styles.body}>
        <Sidebar />
        <main
          className={`${styles.main} ${edgeToEdge ? styles.edgeToEdge : ''}`}
          data-theme={isDarkPage ? 'dark' : undefined}
        >
          {user && <CalledItBanner bar={edgeToEdge} />}
          <Outlet />
          {pathname !== '/' && (
            <img
              src={isDarkPage || edgeToEdge ? '/brand/watermark-white.png' : '/brand/watermark-navy.png'}
              alt=""
              aria-hidden="true"
              className={styles.endMark}
              width={700}
              height={325}
              loading="lazy"
              decoding="async"
            />
          )}
        </main>
      </div>
      <Footer />
      {!user && <StickyGuestCTA />}
      {user && <WelcomeProSheet />}
      <SlipDock />
      <AskLauncher />
    </div>
  );
}
