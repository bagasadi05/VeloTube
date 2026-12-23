import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { ACCENT_THEMES } from '../lib/assets';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  AccentKey,
  AvatarKey,
  ChannelSubscription,
  CompactPlaylistVideo,
  ProfileExtensions,
  ProfilePlaylist,
  SponsorCategory,
  TimestampNote,
  VideoItem,
  WatchHistoryEntry,
  YouTubeProfile,
} from '../types';

const LOCAL_STORAGE_KEY = 'velotube_state_v1';

interface ProfileDataBucket {
  subscriptions: ChannelSubscription[];
  playlists: ProfilePlaylist[];
  history: WatchHistoryEntry[];
}

interface PersistedLocalState {
  activeProfileId: string;
  compactRail: boolean;
  profiles: YouTubeProfile[];
  buckets: Record<string, ProfileDataBucket>;
}

const VALID_AVATARS = new Set<AvatarKey>(['personal', 'work', 'music', 'gaming']);
const VALID_ACCENTS = new Set<AccentKey>(['crimson', 'amber', 'sky', 'emerald', 'violet']);
const VALID_SB_CATS = new Set<SponsorCategory>([
  'sponsor',
  'selfpromo',
  'interaction',
  'intro',
  'outro',
  'preview',
  'filler',
  'music_offtopic',
]);

const DEFAULT_PROFILES: YouTubeProfile[] = [
  {
    id: 'prof-personal',
    name: 'Pribadi',
    avatarKey: 'personal',
    accentColor: 'crimson',
    shortcutIndex: 1,
    homeTopic: 'trending indonesia teknologi film dokumenter',
    adFreeStreamPreferred: true,
    sponsorBlockEnabled: true,
    sponsorCategories: ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro'],
    hideShorts: true,
    hideComments: false,
    hideRelated: false,
    showDislikes: true,
    defaultSpeed: 1,
    audioMode: false,
    ambilightEnabled: true,
    focusTimerMinutes: 0,
    sponsorSkippedSec: 0,
    sponsorSkippedCount: 0,
  },
  {
    id: 'prof-work',
    name: 'Kerja',
    avatarKey: 'work',
    accentColor: 'amber',
    shortcutIndex: 2,
    homeTopic: 'software engineering system design productivity',
    adFreeStreamPreferred: true,
    sponsorBlockEnabled: true,
    sponsorCategories: ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'filler'],
    hideShorts: true,
    hideComments: true,
    hideRelated: true,
    showDislikes: true,
    defaultSpeed: 1.25,
    audioMode: false,
    ambilightEnabled: false,
    focusTimerMinutes: 30,
    sponsorSkippedSec: 0,
    sponsorSkippedCount: 0,
  },
  {
    id: 'prof-music',
    name: 'Musik',
    avatarKey: 'music',
    accentColor: 'violet',
    shortcutIndex: 3,
    homeTopic: 'musik indonesia terbaru lofi jazz live session',
    adFreeStreamPreferred: true,
    sponsorBlockEnabled: true,
    sponsorCategories: ['sponsor', 'intro', 'outro', 'music_offtopic'],
    hideShorts: true,
    hideComments: true,
    hideRelated: false,
    showDislikes: false,
    defaultSpeed: 1,
    audioMode: true,
    ambilightEnabled: true,
    focusTimerMinutes: 0,
    sponsorSkippedSec: 0,
    sponsorSkippedCount: 0,
  },
  {
    id: 'prof-gaming',
    name: 'Gaming',
    avatarKey: 'gaming',
    accentColor: 'emerald',
    shortcutIndex: 4,
    homeTopic: 'gaming indonesia gameplay review 4k',
    adFreeStreamPreferred: true,
    sponsorBlockEnabled: true,
    sponsorCategories: ['sponsor', 'selfpromo', 'interaction'],
    hideShorts: false,
    hideComments: false,
    hideRelated: false,
    showDislikes: true,
    defaultSpeed: 1,
    audioMode: false,
    ambilightEnabled: true,
    focusTimerMinutes: 0,
    sponsorSkippedSec: 0,
    sponsorSkippedCount: 0,
  },
];

function createDefaultBucket(): ProfileDataBucket {
  return {
    subscriptions: [],
    playlists: [
      {
        id: 'watch-later',
        name: 'Tonton Nanti',
        isWatchLater: true,
        items: [],
      },
    ],
    history: [],
  };
}

function hydrateProfile(raw: Partial<YouTubeProfile>, fallbackIdx: number): YouTubeProfile {
  const defaultAccents: AccentKey[] = ['crimson', 'amber', 'violet', 'emerald', 'sky'];
  const avatarKey = VALID_AVATARS.has(raw.avatarKey as AvatarKey)
    ? (raw.avatarKey as AvatarKey)
    : 'personal';
  const accentColor = VALID_ACCENTS.has(raw.accentColor as AccentKey)
    ? (raw.accentColor as AccentKey)
    : defaultAccents[fallbackIdx % defaultAccents.length];

  return {
    id: sanitizeId(String(raw.id || `prof-${Date.now()}-${fallbackIdx}`)),
    name: String(raw.name || 'Profil').slice(0, 40),
    avatarKey,
    accentColor,
    shortcutIndex: Math.min(20, Math.max(1, Number(raw.shortcutIndex || fallbackIdx + 1))),
    homeTopic: String(raw.homeTopic || 'trending indonesia').slice(0, 80),
    adFreeStreamPreferred: Boolean(raw.adFreeStreamPreferred ?? true),
    sponsorBlockEnabled: Boolean(raw.sponsorBlockEnabled ?? true),
    sponsorCategories: Array.isArray(raw.sponsorCategories)
      ? (raw.sponsorCategories.filter((c) => VALID_SB_CATS.has(c as SponsorCategory)) as SponsorCategory[]).slice(0, 8)
      : ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro'],
    hideShorts: Boolean(raw.hideShorts ?? true),
    hideComments: Boolean(raw.hideComments ?? false),
    hideRelated: Boolean(raw.hideRelated ?? false),
    showDislikes: Boolean(raw.showDislikes ?? true),
    defaultSpeed: Math.min(2, Math.max(0.25, Number(raw.defaultSpeed || 1))),
    audioMode: Boolean(raw.audioMode ?? false),
    ambilightEnabled: Boolean(raw.ambilightEnabled ?? true),
    focusTimerMinutes: Math.min(240, Math.max(0, Number(raw.focusTimerMinutes || 0))),
    sponsorSkippedSec: Math.max(0, Number(raw.sponsorSkippedSec || 0)),
    sponsorSkippedCount: Math.max(0, Number(raw.sponsorSkippedCount || 0)),
  };
}

function loadLocalState(): PersistedLocalState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedLocalState;
      if (Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
        return {
          ...parsed,
          profiles: parsed.profiles.map((p, idx) => hydrateProfile(p, idx)),
        };
      }
    }
  } catch {
    // ignore corrupted local storage
  }
  const buckets: Record<string, ProfileDataBucket> = {};
  for (const p of DEFAULT_PROFILES) {
    buckets[p.id] = createDefaultBucket();
  }
  return {
    activeProfileId: DEFAULT_PROFILES[0].id,
    compactRail: false,
    profiles: DEFAULT_PROFILES,
    buckets,
  };
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned || `id-${Date.now()}`;
}

export function useProfilesStore(onNotify?: (msg: string) => void) {
  const [state, setState] = useState<PersistedLocalState>(() => loadLocalState());
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const debounceTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // Persist local cache whenever state updates
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // storage quota full
    }
  }, [state]);

  const activeProfile = useMemo(() => {
    return state.profiles.find((p) => p.id === state.activeProfileId) || state.profiles[0];
  }, [state.profiles, state.activeProfileId]);

  const activeBucket = useMemo(() => {
    return state.buckets[activeProfile.id] || createDefaultBucket();
  }, [state.buckets, activeProfile.id]);

  // Dynamically apply active profile's Dark Cinema accent color token globally
  useEffect(() => {
    const theme = ACCENT_THEMES[activeProfile.accentColor] || ACCENT_THEMES.crimson;
    document.documentElement.style.setProperty('--primary', theme.hex);
    document.documentElement.style.setProperty('--primary-hover', theme.hoverHex);
  }, [activeProfile.accentColor]);

  // Load bucket subcollections for active profile from Firestore when signed in
  const loadCloudBucket = useCallback(async (uid: string, profileId: string) => {
    const subsPath = `users/${uid}/profiles/${profileId}/subscriptions`;
    const plPath = `users/${uid}/profiles/${profileId}/playlists`;
    const histPath = `users/${uid}/profiles/${profileId}/history`;

    try {
      const [subsSnap, plSnap, histSnap] = await Promise.all([
        getDocs(query(collection(db, subsPath), where('ownerId', '==', uid), where('profileId', '==', profileId), limit(50))),
        getDocs(query(collection(db, plPath), where('ownerId', '==', uid), where('profileId', '==', profileId), limit(30))),
        getDocs(query(collection(db, histPath), where('ownerId', '==', uid), where('profileId', '==', profileId), limit(40))),
      ]);

      const subscriptions: ChannelSubscription[] = subsSnap.docs.map((d) => {
        const data = d.data();
        return {
          channelId: String(data.channelId || d.id),
          name: String(data.name || ''),
          url: String(data.url || ''),
          thumbnail: String(data.thumbnail || ''),
        };
      });

      const playlists: ProfilePlaylist[] = plSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || 'Playlist'),
          isWatchLater: Boolean(data.isWatchLater),
          items: Array.isArray(data.items) ? (data.items as CompactPlaylistVideo[]) : [],
        };
      });

      if (!playlists.some((pl) => pl.isWatchLater)) {
        playlists.unshift({ id: 'watch-later', name: 'Tonton Nanti', isWatchLater: true, items: [] });
      }

      const history: WatchHistoryEntry[] = histSnap.docs
        .map((d) => {
          const data = d.data();
          const ts = data.updatedAt?.toMillis ? data.updatedAt.toMillis() : Date.now();
          return {
            videoId: String(data.videoId || d.id),
            title: String(data.title || ''),
            channelName: String(data.channelName || ''),
            channelId: String(data.channelId || ''),
            thumbnail: String(data.thumbnail || ''),
            durationSec: Number(data.durationSec || 0),
            lastPositionSec: Number(data.lastPositionSec || 0),
            notes: Array.isArray(data.notes) ? (data.notes as TimestampNote[]) : [],
            updatedAtMs: ts,
          };
        })
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);

      setState((prev) => ({
        ...prev,
        buckets: {
          ...prev.buckets,
          [profileId]: { subscriptions, playlists, history },
        },
      }));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, subsPath);
    }
  }, []);

  // Auth listener & initial cloud hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) return;

      setSyncing(true);
      const uid = firebaseUser.uid;
      const profilesPath = `users/${uid}/profiles`;

      try {
        const [userDocSnap, profilesSnap] = await Promise.all([
          getDoc(doc(db, 'users', uid)),
          getDocs(query(collection(db, profilesPath), where('ownerId', '==', uid), limit(20))),
        ]);

        if (profilesSnap.empty) {
          const seedProfiles = state.profiles.slice(0, 8);
          await Promise.all(
            seedProfiles.map((prof) =>
              setDoc(doc(db, profilesPath, sanitizeId(prof.id)), {
                ownerId: uid,
                name: prof.name.slice(0, 40),
                avatarKey: prof.avatarKey,
                accentColor: prof.accentColor,
                shortcutIndex: prof.shortcutIndex,
                homeTopic: prof.homeTopic.slice(0, 80),
                adFreeStreamPreferred: prof.adFreeStreamPreferred,
                sponsorBlockEnabled: prof.sponsorBlockEnabled,
                sponsorCategories: prof.sponsorCategories.slice(0, 8),
                hideShorts: prof.hideShorts,
                hideComments: prof.hideComments,
                hideRelated: prof.hideRelated,
                showDislikes: prof.showDislikes,
                defaultSpeed: prof.defaultSpeed,
                audioMode: prof.audioMode,
                ambilightEnabled: prof.ambilightEnabled,
                focusTimerMinutes: prof.focusTimerMinutes,
                sponsorSkippedSec: prof.sponsorSkippedSec,
                sponsorSkippedCount: prof.sponsorSkippedCount,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              })
            )
          );
          await setDoc(doc(db, 'users', uid), {
            ownerId: uid,
            activeProfileId: sanitizeId(seedProfiles[0].id),
            compactRail: state.compactRail,
            updatedAt: serverTimestamp(),
          });
          onNotify?.('Profil tersinkron ke Cloud');
        } else {
          const cloudProfiles: YouTubeProfile[] = profilesSnap.docs
            .map((d, idx) => hydrateProfile({ ...d.data(), id: d.id } as Partial<YouTubeProfile>, idx))
            .sort((a, b) => a.shortcutIndex - b.shortcutIndex);

          const userData = userDocSnap.exists() ? userDocSnap.data() : null;
          const nextActiveId =
            userData && cloudProfiles.some((p) => p.id === userData.activeProfileId)
              ? String(userData.activeProfileId)
              : cloudProfiles[0].id;

          setState((prev) => ({
            ...prev,
            profiles: cloudProfiles,
            activeProfileId: nextActiveId,
            compactRail: userData ? Boolean(userData.compactRail) : prev.compactRail,
          }));

          await loadCloudBucket(uid, nextActiveId);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, profilesPath);
      } finally {
        setSyncing(false);
      }
    });
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      onNotify?.('Terhubung ke Firebase Cloud');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal masuk Google';
      if (!message.includes('popup-closed-by-user')) {
        onNotify?.('Login Google dibatalkan atau gagal');
      }
    }
  }, [onNotify]);

  const logout = useCallback(async () => {
    await signOut(auth);
    onNotify?.('Keluar · Mode lokal aktif');
  }, [onNotify]);

  const switchProfile = useCallback(
    (profileId: string) => {
      const target = state.profiles.find((p) => p.id === profileId);
      if (!target || target.id === state.activeProfileId) return;

      setState((prev) => ({
        ...prev,
        activeProfileId: profileId,
        buckets: prev.buckets[profileId]
          ? prev.buckets
          : { ...prev.buckets, [profileId]: createDefaultBucket() },
      }));
      onNotify?.(`Profil: ${target.name}`);

      if (user) {
        void loadCloudBucket(user.uid, profileId);
        const userRef = doc(db, 'users', user.uid);
        updateDoc(userRef, {
          activeProfileId: profileId,
          updatedAt: serverTimestamp(),
        }).catch(() => {
          setDoc(userRef, {
            ownerId: user.uid,
            activeProfileId: profileId,
            compactRail: state.compactRail,
            updatedAt: serverTimestamp(),
          }).catch((e) => handleFirestoreError(e, OperationType.WRITE, `users/${user.uid}`));
        });
      }
    },
    [state.profiles, state.activeProfileId, state.compactRail, user, loadCloudBucket, onNotify]
  );

  // Alt+1..9 instant profile switching
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= 9) {
        const target = state.profiles[num - 1];
        if (target) {
          e.preventDefault();
          switchProfile(target.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.profiles, switchProfile]);

  const toggleCompactRail = useCallback(() => {
    setState((prev) => {
      const next = !prev.compactRail;
      if (user) {
        updateDoc(doc(db, 'users', user.uid), {
          compactRail: next,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      return { ...prev, compactRail: next };
    });
  }, [user]);

  const createProfile = useCallback(
    async (input: {
      name: string;
      avatarKey: AvatarKey;
      accentColor?: AccentKey;
      homeTopic: string;
      preset?: 'focus' | 'music' | 'standard';
    }) => {
      const cleanName = input.name.trim().slice(0, 40);
      if (!cleanName) return;
      const id = sanitizeId(`prof-${Date.now()}`);
      const shortcutIndex = Math.min(20, state.profiles.length + 1);
      const isFocus = input.preset === 'focus';
      const isMusic = input.preset === 'music';

      const newProfile: YouTubeProfile = {
        id,
        name: cleanName,
        avatarKey: input.avatarKey,
        accentColor: input.accentColor || (isFocus ? 'amber' : isMusic ? 'violet' : 'crimson'),
        shortcutIndex,
        homeTopic: input.homeTopic.trim().slice(0, 80) || 'trending indonesia',
        adFreeStreamPreferred: true,
        sponsorBlockEnabled: true,
        sponsorCategories: isMusic
          ? ['sponsor', 'intro', 'outro', 'music_offtopic']
          : ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro'],
        hideShorts: true,
        hideComments: isFocus || isMusic,
        hideRelated: isFocus,
        showDislikes: true,
        defaultSpeed: isFocus ? 1.25 : 1,
        audioMode: isMusic,
        ambilightEnabled: !isFocus,
        focusTimerMinutes: isFocus ? 30 : 0,
        sponsorSkippedSec: 0,
        sponsorSkippedCount: 0,
      };

      setState((prev) => ({
        ...prev,
        activeProfileId: id,
        profiles: [...prev.profiles, newProfile],
        buckets: { ...prev.buckets, [id]: createDefaultBucket() },
      }));
      onNotify?.(`Profil "${cleanName}" dibuat`);

      if (user) {
        const path = `users/${user.uid}/profiles/${id}`;
        try {
          await setDoc(doc(db, `users/${user.uid}/profiles`, id), {
            ownerId: user.uid,
            name: newProfile.name,
            avatarKey: newProfile.avatarKey,
            accentColor: newProfile.accentColor,
            shortcutIndex: newProfile.shortcutIndex,
            homeTopic: newProfile.homeTopic,
            adFreeStreamPreferred: newProfile.adFreeStreamPreferred,
            sponsorBlockEnabled: newProfile.sponsorBlockEnabled,
            sponsorCategories: newProfile.sponsorCategories,
            hideShorts: newProfile.hideShorts,
            hideComments: newProfile.hideComments,
            hideRelated: newProfile.hideRelated,
            showDislikes: newProfile.showDislikes,
            defaultSpeed: newProfile.defaultSpeed,
            audioMode: newProfile.audioMode,
            ambilightEnabled: newProfile.ambilightEnabled,
            focusTimerMinutes: newProfile.focusTimerMinutes,
            sponsorSkippedSec: 0,
            sponsorSkippedCount: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await updateDoc(doc(db, 'users', user.uid), {
            activeProfileId: id,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path);
        }
      }
    },
    [state.profiles.length, user, onNotify]
  );

  const updateProfileMeta = useCallback(
    async (
      profileId: string,
      patch: { name: string; avatarKey: AvatarKey; accentColor: AccentKey; homeTopic: string }
    ) => {
      const cleanName = patch.name.trim().slice(0, 40);
      const cleanTopic = patch.homeTopic.trim().slice(0, 80) || 'trending indonesia';
      if (!cleanName) return;

      setState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === profileId
            ? {
                ...p,
                name: cleanName,
                avatarKey: patch.avatarKey,
                accentColor: patch.accentColor,
                homeTopic: cleanTopic,
              }
            : p
        ),
      }));
      onNotify?.(`Profil "${cleanName}" diperbarui`);

      if (user) {
        const path = `users/${user.uid}/profiles/${profileId}`;
        try {
          await updateDoc(doc(db, `users/${user.uid}/profiles`, profileId), {
            name: cleanName,
            avatarKey: patch.avatarKey,
            accentColor: patch.accentColor,
            homeTopic: cleanTopic,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }
    },
    [user, onNotify]
  );

  const deleteProfile = useCallback(
    async (profileId: string) => {
      if (state.profiles.length <= 1) {
        onNotify?.('Minimal harus ada 1 profil aktif');
        return;
      }
      const remaining = state.profiles.filter((p) => p.id !== profileId);
      const nextActive = state.activeProfileId === profileId ? remaining[0].id : state.activeProfileId;

      setState((prev) => {
        const nextBuckets = { ...prev.buckets };
        delete nextBuckets[profileId];
        return {
          ...prev,
          profiles: remaining,
          activeProfileId: nextActive,
          buckets: nextBuckets,
        };
      });
      onNotify?.('Profil dihapus');

      if (user) {
        const path = `users/${user.uid}/profiles/${profileId}`;
        try {
          await deleteDoc(doc(db, `users/${user.uid}/profiles`, profileId));
          await updateDoc(doc(db, 'users', user.uid), {
            activeProfileId: nextActive,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      }
    },
    [state.profiles, state.activeProfileId, user, onNotify]
  );

  const updateProfileExtensions = useCallback(
    (patch: Partial<ProfileExtensions>) => {
      const profileId = activeProfile.id;
      setState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) => (p.id === profileId ? { ...p, ...patch } : p)),
      }));

      if (user) {
        const timerKey = `ext:${profileId}`;
        if (debounceTimers.current[timerKey]) {
          clearTimeout(debounceTimers.current[timerKey]);
        }
        debounceTimers.current[timerKey] = setTimeout(() => {
          const path = `users/${user.uid}/profiles/${profileId}`;
          const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
          const allowedKeys: Array<keyof ProfileExtensions> = [
            'adFreeStreamPreferred',
            'sponsorBlockEnabled',
            'sponsorCategories',
            'hideShorts',
            'hideComments',
            'hideRelated',
            'showDislikes',
            'defaultSpeed',
            'audioMode',
            'ambilightEnabled',
            'focusTimerMinutes',
          ];
          for (const k of allowedKeys) {
            if (patch[k] !== undefined) {
              safePatch[k] = patch[k];
            }
          }
          updateDoc(doc(db, `users/${user.uid}/profiles`, profileId), safePatch).catch((err) =>
            handleFirestoreError(err, OperationType.UPDATE, path)
          );
        }, 650);
      }
    },
    [activeProfile.id, user]
  );

  // Persist cumulative SponsorBlock time-saved telemetry per profile
  const recordSponsorSaved = useCallback(
    (savedSec: number) => {
      if (savedSec <= 0) return;
      const profileId = activeProfile.id;
      let nextSec = activeProfile.sponsorSkippedSec + savedSec;
      let nextCount = activeProfile.sponsorSkippedCount + 1;

      setState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) => {
          if (p.id !== profileId) return p;
          nextSec = Math.min(10_000_000, p.sponsorSkippedSec + savedSec);
          nextCount = Math.min(1_000_000, p.sponsorSkippedCount + 1);
          return { ...p, sponsorSkippedSec: nextSec, sponsorSkippedCount: nextCount };
        }),
      }));

      if (user) {
        const timerKey = `sbstat:${profileId}`;
        if (debounceTimers.current[timerKey]) clearTimeout(debounceTimers.current[timerKey]);
        debounceTimers.current[timerKey] = setTimeout(() => {
          updateDoc(doc(db, `users/${user.uid}/profiles`, profileId), {
            sponsorSkippedSec: nextSec,
            sponsorSkippedCount: nextCount,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }, 1200);
      }
    },
    [activeProfile.id, activeProfile.sponsorSkippedSec, activeProfile.sponsorSkippedCount, user]
  );

  // Export & Import Profiles JSON Backup
  const exportProfilesJson = useCallback(() => {
    const payload = {
      app: 'VeloTube',
      version: 1,
      exportedAt: new Date().toISOString(),
      profiles: state.profiles,
      buckets: state.buckets,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `velotube-profiles-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('Backup profil JSON diunduh');
  }, [state.profiles, state.buckets, onNotify]);

  const importProfilesJson = useCallback(
    async (rawText: string) => {
      try {
        const parsed = JSON.parse(rawText) as {
          profiles?: Array<Partial<YouTubeProfile>>;
          buckets?: Record<string, Partial<ProfileDataBucket>>;
        };
        if (!Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
          onNotify?.('Format file JSON profil tidak valid');
          return false;
        }

        const sanitizedProfiles = parsed.profiles.slice(0, 12).map((p, idx) => hydrateProfile(p, idx));
        const sanitizedBuckets: Record<string, ProfileDataBucket> = {};
        for (const p of sanitizedProfiles) {
          const b = parsed.buckets?.[p.id];
          sanitizedBuckets[p.id] = {
            subscriptions: Array.isArray(b?.subscriptions) ? b.subscriptions.slice(0, 50) : [],
            playlists:
              Array.isArray(b?.playlists) && b.playlists.length > 0
                ? b.playlists.slice(0, 30)
                : createDefaultBucket().playlists,
            history: Array.isArray(b?.history) ? b.history.slice(0, 40) : [],
          };
        }

        setState((prev) => ({
          ...prev,
          activeProfileId: sanitizedProfiles[0].id,
          profiles: sanitizedProfiles,
          buckets: sanitizedBuckets,
        }));

        if (user) {
          const uid = user.uid;
          await Promise.all(
            sanitizedProfiles.map((prof) =>
              setDoc(doc(db, `users/${uid}/profiles`, sanitizeId(prof.id)), {
                ownerId: uid,
                name: prof.name,
                avatarKey: prof.avatarKey,
                accentColor: prof.accentColor,
                shortcutIndex: prof.shortcutIndex,
                homeTopic: prof.homeTopic,
                adFreeStreamPreferred: prof.adFreeStreamPreferred,
                sponsorBlockEnabled: prof.sponsorBlockEnabled,
                sponsorCategories: prof.sponsorCategories,
                hideShorts: prof.hideShorts,
                hideComments: prof.hideComments,
                hideRelated: prof.hideRelated,
                showDislikes: prof.showDislikes,
                defaultSpeed: prof.defaultSpeed,
                audioMode: prof.audioMode,
                ambilightEnabled: prof.ambilightEnabled,
                focusTimerMinutes: prof.focusTimerMinutes,
                sponsorSkippedSec: prof.sponsorSkippedSec,
                sponsorSkippedCount: prof.sponsorSkippedCount,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }).catch(() => {})
            )
          );
        }

        onNotify?.(`${sanitizedProfiles.length} profil berhasil diimpor`);
        return true;
      } catch {
        onNotify?.('Gagal membaca file JSON profil');
        return false;
      }
    },
    [user, onNotify]
  );

  const toggleSubscription = useCallback(
    async (channel: ChannelSubscription) => {
      const profileId = activeProfile.id;
      const cleanChannelId = sanitizeId(channel.channelId || `ch-${channel.name.toLowerCase().replace(/\s+/g, '-')}`);
      const exists = activeBucket.subscriptions.some((s) => s.channelId === cleanChannelId);

      setState((prev) => {
        const bucket = prev.buckets[profileId] || createDefaultBucket();
        const nextSubs = exists
          ? bucket.subscriptions.filter((s) => s.channelId !== cleanChannelId)
          : [{ ...channel, channelId: cleanChannelId, subscribedAtMs: Date.now() }, ...bucket.subscriptions];
        return {
          ...prev,
          buckets: { ...prev.buckets, [profileId]: { ...bucket, subscriptions: nextSubs } },
        };
      });

      onNotify?.(exists ? `Berhenti langganan ${channel.name}` : `Berlangganan ${channel.name}`);

      if (user) {
        const colPath = `users/${user.uid}/profiles/${profileId}/subscriptions`;
        try {
          if (exists) {
            await deleteDoc(doc(db, colPath, cleanChannelId));
          } else {
            await setDoc(doc(db, colPath, cleanChannelId), {
              ownerId: user.uid,
              profileId,
              channelId: cleanChannelId,
              name: channel.name.slice(0, 120),
              url: channel.url.slice(0, 300),
              thumbnail: channel.thumbnail.slice(0, 300),
              subscribedAt: serverTimestamp(),
            });
          }
        } catch (error) {
          handleFirestoreError(error, exists ? OperationType.DELETE : OperationType.CREATE, `${colPath}/${cleanChannelId}`);
        }
      }
    },
    [activeProfile.id, activeBucket.subscriptions, user, onNotify]
  );

  const saveVideoToPlaylist = useCallback(
    async (playlistId: string, video: VideoItem) => {
      const profileId = activeProfile.id;
      const bucket = state.buckets[profileId] || createDefaultBucket();
      const targetPl = bucket.playlists.find((p) => p.id === playlistId) || bucket.playlists[0];
      if (!targetPl) return;

      const compact: CompactPlaylistVideo = {
        videoId: video.videoId,
        title: video.title.slice(0, 160),
        channelName: video.channelName.slice(0, 80),
        channelId: video.channelId.slice(0, 64),
        thumbnail: video.thumbnail.slice(0, 240),
        durationSec: video.durationSec,
        durationLabel: video.durationLabel,
      };

      const exists = targetPl.items.some((i) => i.videoId === video.videoId);
      const nextItems = exists
        ? targetPl.items.filter((i) => i.videoId !== video.videoId)
        : [compact, ...targetPl.items].slice(0, 100);

      setState((prev) => {
        const b = prev.buckets[profileId] || createDefaultBucket();
        return {
          ...prev,
          buckets: {
            ...prev.buckets,
            [profileId]: {
              ...b,
              playlists: b.playlists.map((p) => (p.id === targetPl.id ? { ...p, items: nextItems } : p)),
            },
          },
        };
      });

      onNotify?.(exists ? `Dihapus dari ${targetPl.name}` : `Disimpan ke ${targetPl.name}`);

      if (user) {
        const colPath = `users/${user.uid}/profiles/${profileId}/playlists`;
        const ref = doc(db, colPath, sanitizeId(targetPl.id));
        try {
          const snap = await getDoc(ref);
          if (snap.exists()) {
            await updateDoc(ref, { items: nextItems, updatedAt: serverTimestamp() });
          } else {
            await setDoc(ref, {
              ownerId: user.uid,
              profileId,
              name: targetPl.name.slice(0, 80),
              isWatchLater: targetPl.isWatchLater,
              items: nextItems,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `${colPath}/${targetPl.id}`);
        }
      }
    },
    [activeProfile.id, state.buckets, user, onNotify]
  );

  const createPlaylist = useCallback(
    async (name: string) => {
      const cleanName = name.trim().slice(0, 80);
      if (!cleanName) return;
      const profileId = activeProfile.id;
      const id = sanitizeId(`pl-${Date.now()}`);
      const newPl: ProfilePlaylist = { id, name: cleanName, isWatchLater: false, items: [] };

      setState((prev) => {
        const b = prev.buckets[profileId] || createDefaultBucket();
        return {
          ...prev,
          buckets: {
            ...prev.buckets,
            [profileId]: { ...b, playlists: [...b.playlists, newPl] },
          },
        };
      });
      onNotify?.(`Playlist "${cleanName}" dibuat`);

      if (user) {
        const colPath = `users/${user.uid}/profiles/${profileId}/playlists`;
        try {
          await setDoc(doc(db, colPath, id), {
            ownerId: user.uid,
            profileId,
            name: cleanName,
            isWatchLater: false,
            items: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `${colPath}/${id}`);
        }
      }
    },
    [activeProfile.id, user, onNotify]
  );

  const recordWatchHistory = useCallback(
    (video: VideoItem, positionSec: number, durationSec: number) => {
      const profileId = activeProfile.id;
      const safePos = Math.max(0, Math.min(86400, Math.floor(positionSec)));
      const safeDur = Math.max(0, Math.min(86400, Math.floor(durationSec || video.durationSec || 0)));

      setState((prev) => {
        const b = prev.buckets[profileId] || createDefaultBucket();
        const existingEntry = b.history.find((h) => h.videoId === video.videoId);
        const nextEntry: WatchHistoryEntry = {
          videoId: video.videoId,
          title: video.title.slice(0, 200),
          channelName: video.channelName.slice(0, 120),
          channelId: video.channelId.slice(0, 64),
          thumbnail: video.thumbnail.slice(0, 300),
          durationSec: safeDur,
          lastPositionSec: safePos,
          notes: existingEntry?.notes || [],
          updatedAtMs: Date.now(),
        };
        const filtered = b.history.filter((h) => h.videoId !== video.videoId);
        return {
          ...prev,
          buckets: {
            ...prev.buckets,
            [profileId]: { ...b, history: [nextEntry, ...filtered].slice(0, 40) },
          },
        };
      });

      if (user) {
        const timerKey = `hist:${profileId}:${video.videoId}`;
        if (debounceTimers.current[timerKey]) {
          clearTimeout(debounceTimers.current[timerKey]);
        }
        debounceTimers.current[timerKey] = setTimeout(async () => {
          const colPath = `users/${user.uid}/profiles/${profileId}/history`;
          const ref = doc(db, colPath, video.videoId);
          try {
            const snap = await getDoc(ref);
            if (snap.exists()) {
              await updateDoc(ref, {
                lastPositionSec: safePos,
                durationSec: safeDur,
                updatedAt: serverTimestamp(),
              });
            } else {
              await setDoc(ref, {
                ownerId: user.uid,
                profileId,
                videoId: video.videoId,
                title: video.title.slice(0, 200),
                channelName: video.channelName.slice(0, 120),
                channelId: video.channelId.slice(0, 64),
                thumbnail: video.thumbnail.slice(0, 300),
                durationSec: safeDur,
                lastPositionSec: safePos,
                notes: [],
                updatedAt: serverTimestamp(),
              });
            }
          } catch (error) {
            handleFirestoreError(error, OperationType.WRITE, `${colPath}/${video.videoId}`);
          }
        }, 4000);
      }
    },
    [activeProfile.id, user]
  );

  const addTimestampNote = useCallback(
    async (video: VideoItem, timeSec: number, text: string) => {
      const clean = text.trim().slice(0, 140);
      if (!clean) return;
      const profileId = activeProfile.id;
      const newNote: TimestampNote = {
        id: `n-${Date.now()}`,
        timeSec: Math.max(0, Math.floor(timeSec)),
        text: clean,
      };

      let nextNotes: TimestampNote[] = [newNote];
      setState((prev) => {
        const b = prev.buckets[profileId] || createDefaultBucket();
        const existingEntry = b.history.find((h) => h.videoId === video.videoId);
        nextNotes = [...(existingEntry?.notes || []), newNote].slice(-20);
        const nextEntry: WatchHistoryEntry = existingEntry
          ? { ...existingEntry, notes: nextNotes, updatedAtMs: Date.now() }
          : {
              videoId: video.videoId,
              title: video.title.slice(0, 200),
              channelName: video.channelName.slice(0, 120),
              channelId: video.channelId.slice(0, 64),
              thumbnail: video.thumbnail.slice(0, 300),
              durationSec: video.durationSec || 0,
              lastPositionSec: Math.floor(timeSec),
              notes: nextNotes,
              updatedAtMs: Date.now(),
            };
        return {
          ...prev,
          buckets: {
            ...prev.buckets,
            [profileId]: {
              ...b,
              history: [nextEntry, ...b.history.filter((h) => h.videoId !== video.videoId)].slice(0, 40),
            },
          },
        };
      });

      if (user) {
        const colPath = `users/${user.uid}/profiles/${profileId}/history`;
        const ref = doc(db, colPath, video.videoId);
        try {
          const snap = await getDoc(ref);
          if (snap.exists()) {
            await updateDoc(ref, { notes: nextNotes, updatedAt: serverTimestamp() });
          } else {
            await setDoc(ref, {
              ownerId: user.uid,
              profileId,
              videoId: video.videoId,
              title: video.title.slice(0, 200),
              channelName: video.channelName.slice(0, 120),
              channelId: video.channelId.slice(0, 64),
              thumbnail: video.thumbnail.slice(0, 300),
              durationSec: video.durationSec || 0,
              lastPositionSec: Math.floor(timeSec),
              notes: nextNotes,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `${colPath}/${video.videoId}`);
        }
      }
    },
    [activeProfile.id, user]
  );

  const removeTimestampNote = useCallback(
    async (videoId: string, noteId: string) => {
      const profileId = activeProfile.id;
      let nextNotes: TimestampNote[] = [];
      setState((prev) => {
        const b = prev.buckets[profileId] || createDefaultBucket();
        return {
          ...prev,
          buckets: {
            ...prev.buckets,
            [profileId]: {
              ...b,
              history: b.history.map((h) => {
                if (h.videoId !== videoId) return h;
                nextNotes = h.notes.filter((n) => n.id !== noteId);
                return { ...h, notes: nextNotes };
              }),
            },
          },
        };
      });

      if (user) {
        const colPath = `users/${user.uid}/profiles/${profileId}/history`;
        const ref = doc(db, colPath, videoId);
        updateDoc(ref, { notes: nextNotes, updatedAt: serverTimestamp() }).catch(() => {});
      }
    },
    [activeProfile.id, user]
  );

  const removeHistoryEntry = useCallback(
    async (videoId: string) => {
      const profileId = activeProfile.id;
      setState((prev) => {
        const b = prev.buckets[profileId] || createDefaultBucket();
        return {
          ...prev,
          buckets: {
            ...prev.buckets,
            [profileId]: {
              ...b,
              history: b.history.filter((h) => h.videoId !== videoId),
            },
          },
        };
      });
      if (user) {
        deleteDoc(doc(db, `users/${user.uid}/profiles/${profileId}/history`, videoId)).catch(() => {});
      }
    },
    [activeProfile.id, user]
  );

  return {
    user,
    authReady,
    syncing,
    profiles: state.profiles,
    activeProfile,
    activeBucket,
    compactRail: state.compactRail,
    signInWithGoogle,
    logout,
    switchProfile,
    toggleCompactRail,
    createProfile,
    updateProfileMeta,
    deleteProfile,
    updateProfileExtensions,
    recordSponsorSaved,
    exportProfilesJson,
    importProfilesJson,
    toggleSubscription,
    saveVideoToPlaylist,
    createPlaylist,
    recordWatchHistory,
    addTimestampNote,
    removeTimestampNote,
    removeHistoryEntry,
  };
}
