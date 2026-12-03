/**
 * useFollowTeam: follow and unfollow a team from any page.
 *
 * One path for every sport and surface: a signed-out tap is remembered and
 * sent to sign-up, the free limit is checked across all sports, the change
 * shows at once and is undone if the server says no.
 */
import { useState, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getSupabase } from '../lib/supabaseClient';
import usePinnedTeams, { getAllPinnedSlugs } from './usePinnedTeams';
import { usePlan } from './usePlan';
import { useTeamPin } from './useTeamPin';
import { notifyPinnedChanged } from '../utils/pinnedSync';
import { rememberPendingFollow } from '../utils/pendingFollow';
import { PLAN_LIMITS } from '../lib/entitlements';
import { track } from '../analytics/index';
import { trackTeamPinBlocked, refreshTeamPersonPropertiesFromBackend } from '../analytics/teamPinTracking';

export const FREE_FOLLOW_LIMIT = PLAN_LIMITS.free.maxPinnedTeams;
export const LIMIT_MESSAGE = `Free plans can follow ${FREE_FOLLOW_LIMIT} teams across all sports.`;

export default function useFollowTeam(sport, surface) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { pinnedTeams, addTeam, removeTeam, isPinned } = usePinnedTeams({ sport });
  const { isPro } = usePlan();
  const { pinTeam, unpinTeam, isPinning } = useTeamPin();
  // null, or { kind: 'limit' | 'error', message }
  const [notice, setNotice] = useState(null);

  const userId = user?.id || null;
  const settle = useCallback(async () => {
    try {
      const sb = getSupabase();
      if (sb && userId) await refreshTeamPersonPropertiesFromBackend(sb, userId);
    } catch { /* analytics only */ }
    notifyPinnedChanged(getAllPinnedSlugs(), 'home');
  }, [userId]);

  const follow = useCallback(async (slug, opts = {}) => {
    const from = opts.surface || surface || `${sport}_unknown`;
    if (!userId) {
      rememberPendingFollow({ sport, slug, surface: from });
      track('team_follow_guest_tap', { sport, team_slug: slug, surface: from });
      navigate(`/settings?next=${encodeURIComponent(location.pathname)}`);
      return { ok: false, reason: 'auth_required' };
    }
    const total = getAllPinnedSlugs().length;
    if (!isPro && total >= FREE_FOLLOW_LIMIT) {
      trackTeamPinBlocked(slug, { sport, surface: from, reason: 'limit_exceeded', planTier: 'free', teamCount: total });
      setNotice({ kind: 'limit', message: LIMIT_MESSAGE });
      return { ok: false, reason: 'limit_exceeded' };
    }
    addTeam(slug);
    setNotice(null);
    const result = await pinTeam(slug, { sport, surface: from, planTier: isPro ? 'pro' : 'free' });
    if (!result.ok) {
      removeTeam(slug);
      setNotice(result.reason
        ? { kind: 'limit', message: LIMIT_MESSAGE }
        : { kind: 'error', message: 'Could not follow this team. Try again.' });
      return result;
    }
    await settle();
    return result;
  }, [userId, sport, surface, isPro, navigate, location.pathname, addTeam, removeTeam, pinTeam, settle]);

  const unfollow = useCallback(async (slug, opts = {}) => {
    const from = opts.surface || surface || `${sport}_unknown`;
    removeTeam(slug);
    setNotice(null);
    const result = await unpinTeam(slug, { sport, surface: from, planTier: isPro ? 'pro' : 'free' });
    if (!result.ok) {
      addTeam(slug);
      setNotice({ kind: 'error', message: 'Could not unfollow this team. Try again.' });
      return result;
    }
    await settle();
    return result;
  }, [sport, surface, isPro, addTeam, removeTeam, unpinTeam, settle]);

  const toggle = useCallback(
    (slug, opts) => (isPinned(slug) ? unfollow(slug, opts) : follow(slug, opts)),
    [isPinned, follow, unfollow],
  );

  const totalFollowed = getAllPinnedSlugs().length;
  return {
    followed: pinnedTeams,
    isFollowing: isPinned,
    follow,
    unfollow,
    toggle,
    busy: isPinning,
    notice,
    clearNotice: () => setNotice(null),
    isPro,
    signedIn: !!userId,
    totalFollowed,
    atLimit: !isPro && totalFollowed >= FREE_FOLLOW_LIMIT,
  };
}
