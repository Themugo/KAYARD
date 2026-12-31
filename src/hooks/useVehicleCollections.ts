import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { Vehicle } from '../types';
import { getFavorites, setFavorite, FavoriteApiError } from '../services/favoriteApi';
import { getCarById, mapBackendCarToVehicle } from '../services/vehicleApi';
import { recordListingInterest } from '../services/listingInterestApi';

/**
 * Phase 1 architecture hardening: extracted from App.tsx (savedVehicles/
 * comparedVehicles state, toggle handlers, derived lists).
 *
 * Phase 2 (eliminate mock business state): savedVehicles is now backed
 * by the real backend `favorites` API for authenticated users -
 * confirmed real, tested, working (services/favoriteApi.ts). This is a
 * genuine CONNECTED integration, not just a single successful read:
 * fetches the real list on mount/login, and every toggle calls the
 * real idempotent POST/DELETE /api/favorites/:carId endpoints with optimistic UI
 * update and rollback on failure.
 *
 * A real, permanent behavioral split, not a network-failure fallback:
 * the backend's favorite routes are auth-required (confirmed via
 * `router.use(protect)` in favoriteRoutes.js) - there is no anonymous-
 * favorites concept on the backend at all. So:
 * - Logged in: real API is the source of truth. A network failure
 *   here IS treated as a genuine error condition (surfaced via
 *   favoritesError), not silently swallowed, since a logged-in user
 *   reasonably expects their real saved list to load.
 * - Logged out: local-only state (the original, pre-Phase-2 behavior,
 *   starting empty and populated only by explicit user actions - this is not a
 *   fallback for a failure, it's the correct, permanent behavior for
 *   a user the backend has no way to persist anything for.
 *
 * Comparison selection is intentionally not owned here. Phase 47 consolidates
 * comparison into CompareContext, the app's existing persisted client-state
 * boundary, so favorites and comparison no longer have competing sources.
 */
const GUEST_SAVED_KEY = 'kayard.guestSavedVehicles';
function readGuestSaved(): string[] {
  try {
    const raw = window.localStorage.getItem(GUEST_SAVED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 100) : [];
  } catch { return []; }
}
function writeGuestSaved(ids: string[]) {
  try {
    if (ids.length) window.localStorage.setItem(GUEST_SAVED_KEY, JSON.stringify(ids.slice(0, 100)));
    else window.localStorage.removeItem(GUEST_SAVED_KEY);
  } catch { /* private mode: guest saves stay in memory only */ }
}

export function useVehicleCollections(vehicles: Vehicle[], userId?: string | null) {
  const [savedVehicles, setSavedVehicles] = useState<string[]>([]);
  const [isFetchingFavorites, setIsFetchingFavorites] = useState<boolean>(false);
  const [favoritesError, setFavoritesError] = useState<string | null>(null);
  const [favoritesErrorUserId, setFavoritesErrorUserId] = useState<string | null>(null);
  const [savedVehiclesSessionUserId, setSavedVehiclesSessionUserId] = useState<string | null>(null);
  const [favoritesReloadKey, setFavoritesReloadKey] = useState(0);
  const [resolvedSavedVehicles, setResolvedSavedVehicles] = useState<Record<string, Vehicle>>({});
  // Tracks in-flight optimistic toggles by car ID, so a rapid
  // double-click can't race itself into an inconsistent state - a
  // second toggle on the same ID while one is already in flight is
  // ignored rather than sent, matching this program's established
  // "don't introduce new race conditions while fixing old ones"
  // caution (Phase 8).
  const pendingToggles = useRef<Set<string>>(new Set());
  const guestSavedRef = useRef<string[]>(readGuestSaved());
  const activeUserIdRef = useRef(userId || null);
  activeUserIdRef.current = userId || null;

  // Fetch real favorites on mount / whenever the authenticated user
  // changes (covers login and logout during the same session, not
  // just app-load). Logged out (userId falsy): does nothing, leaves
  // the local default in place - the correct behavior per this hook's
  // own documented split above, not a fetch that was skipped by
  // accident.
  useEffect(() => {
    if (!userId) {
      // A logout is a hard session boundary. Never leak the previous
      // authenticated user's saved vehicles into another session.
      // Only the visitor's own browser-held picks (never an account's list) are shown while signed out.
      guestSavedRef.current = readGuestSaved();
      setSavedVehicles(guestSavedRef.current);
      setResolvedSavedVehicles({});
      setFavoritesError(null);
      setFavoritesErrorUserId(null);
      setSavedVehiclesSessionUserId(null);
      setIsFetchingFavorites(false);
      return;
    }
    let cancelled = false;
    // On account switches the old session key no longer matches and is masked.
    // On same-account refreshes, retain the last known list until the new result arrives.
    setIsFetchingFavorites(true);
    setFavoritesError(null);
    setFavoritesErrorUserId(null);
    (async () => {
      try {
        const res = await getFavorites({ limit: 50 });
        if (!cancelled) {
          const ids = res.favorites
            .map((f) => f.id || f._id)
            .filter((id): id is string => Boolean(id));
          // Vehicles saved while signed out join the account's list, then the browser copy is cleared.
          const guestIds = readGuestSaved().filter((id) => !ids.includes(id));
          const remaining: string[] = [];
          for (const gid of guestIds) {
            if (cancelled || activeUserIdRef.current !== userId) return;
            try { const r = await setFavorite(gid, true); if (r.favorited) ids.push(gid); } catch { remaining.push(gid); }
          }
          if (cancelled || activeUserIdRef.current !== userId) return;
          writeGuestSaved(remaining);
          guestSavedRef.current = remaining;
          setSavedVehicles(ids);

          // The saved-vehicle tab must not depend on the current marketplace
          // page containing the user's saved IDs. Resolve any saved listing
          // that is outside the current inventory slice through the canonical
          // single-vehicle API. This mirrors the compare/deep-link boundary and
          // prevents pagination from making real saved vehicles disappear.
          const visibleIds = new Set(vehicles.map((vehicle) => vehicle.id));
          const missingIds = ids.filter((id) => !visibleIds.has(id));
          if (missingIds.length > 0) {
            const resolved = await Promise.all(missingIds.map(async (id) => {
              try {
                const car = await getCarById(id);
                return car ? [id, mapBackendCarToVehicle(car)] as const : [id, null] as const;
              } catch {
                return [id, null] as const;
              }
            }));
            if (!cancelled) {
              setResolvedSavedVehicles((prev) => {
                const next = { ...prev };
                for (const [id, vehicle] of resolved) if (vehicle) next[id] = vehicle;
                return next;
              });
            }
          }
          if (!cancelled) setSavedVehiclesSessionUserId(userId);
        }
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof FavoriteApiError
              ? err.message
              : 'Unable to load your saved vehicles right now.';
          setFavoritesError(message);
          setFavoritesErrorUserId(userId);
          // Deliberately does NOT clear savedVehicles on failure - a
          // logged-in user who briefly loses connectivity shouldn't
          // see their previously-known saved list vanish; it simply
          // stops being confirmed-fresh until the next successful
          // fetch or toggle.
        }
      } finally {
        if (!cancelled) setIsFetchingFavorites(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, favoritesReloadKey]);

  // Toggle Save - real API call when authenticated, local-only
  // otherwise. Optimistic: UI updates immediately, rolled back if the
  // real request fails, so the interaction still feels instant (the
  // pre-Phase-2 behavior) while now reflecting real, persisted state.
  const handleToggleSave = useCallback(async (id: string): Promise<boolean | undefined> => {
    if (!userId) {
      // Not authenticated - same local-only behavior as before Phase 2,
      // since there is no backend concept to connect to for an
      // anonymous visitor.
      const nextState = !guestSavedRef.current.includes(id);
      const next = nextState ? [...guestSavedRef.current, id] : guestSavedRef.current.filter(item => item !== id);
      guestSavedRef.current = next;
      setSavedVehicles(next);
      writeGuestSaved(next);
      void recordListingInterest(id, nextState ? 'guest_saved' : 'guest_removed');
      return nextState;
    }

    if (isFetchingFavorites || pendingToggles.current.has(id)) return; // ignore a rapid re-click while one is in flight
    pendingToggles.current.add(id);

    const currentAccountSaved = savedVehiclesSessionUserId === userId ? savedVehicles : [];
    const wasSaved = currentAccountSaved.includes(id);
    // Optimistic update uses only the active account's confirmed collection.
    setSavedVehicles(prev => { const ids = savedVehiclesSessionUserId === userId ? prev : []; return wasSaved ? ids.filter(item => item !== id) : ids.includes(id) ? ids : [...ids, id]; });
    setSavedVehiclesSessionUserId(userId);
    if (wasSaved) setResolvedSavedVehicles((prev) => { const next = { ...prev }; delete next[id]; return next; });
    setFavoritesError(null);
    setFavoritesErrorUserId(null);

    return setFavorite(id, !wasSaved)
      .then((res) => {
        if (activeUserIdRef.current !== userId) return undefined;
        setSavedVehiclesSessionUserId(userId);
        setFavoritesErrorUserId(null);
        // Reconcile with the server's actual result rather than
        // trusting the optimistic guess blindly - protects against a
        // state drift if something else (another tab, a concurrent
        // action) changed the real favorite state between the
        // optimistic update and this response.
        setSavedVehicles((prev) => {
          const isSaved = prev.includes(id);
          if (res.favorited === isSaved) return prev;
          return res.favorited ? [...prev, id] : prev.filter((item) => item !== id);
        });
        return res.favorited;
      })
      .catch((err) => {
        if (activeUserIdRef.current !== userId) return undefined;
        // Roll back the optimistic update on failure.
        setSavedVehicles((prev) => (wasSaved ? [...prev, id] : prev.filter((item) => item !== id)));
        const message =
          err instanceof FavoriteApiError ? err.message : 'Unable to update your saved vehicles right now.';
        setFavoritesError(message);
        setFavoritesErrorUserId(userId);
        return undefined;
      })
      .finally(() => {
        pendingToggles.current.delete(id);
      });
  }, [userId, savedVehicles, savedVehiclesSessionUserId, isFetchingFavorites]);

  const visibleSavedVehicles = useMemo(() => userId ? (savedVehiclesSessionUserId === userId ? savedVehicles : []) : savedVehicles, [userId, savedVehiclesSessionUserId, savedVehicles]);
  const savedVehiclesList = useMemo(() => {
    const currentById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
    return visibleSavedVehicles
      .map((id) => currentById.get(id) || resolvedSavedVehicles[id])
      .filter((vehicle): vehicle is Vehicle => Boolean(vehicle));
  }, [vehicles, visibleSavedVehicles, resolvedSavedVehicles]);

  return {
    savedVehicles: visibleSavedVehicles,
    savedVehiclesList,
    handleToggleSave,
    isFetchingFavorites,
    favoritesError,
    favoritesErrorUserId,
    savedVehiclesSessionUserId,
    refreshSavedVehicles: () => setFavoritesReloadKey((value) => value + 1),
  };
}
