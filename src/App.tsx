import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Cloud,
  CloudOff,
  Compass,
  History,
  ListVideo,
  LogOut,
  Menu,
  Play,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import { ExtensionsDeck } from './components/ExtensionsDeck';
import { OfflineBanner, PWAInstallTrigger } from './components/PWAInstallSheet';
import { ProfileModal } from './components/ProfileModal';
import { UnifiedPlayer, type UnifiedPlayerHandle } from './components/UnifiedPlayer';
import { VideoCard } from './components/VideoCard';
import { WatchDetailsPanel } from './components/WatchDetailsPanel';
import { useProfilesStore } from './hooks/useProfilesStore';
import { HOME_CATEGORIES, VISUAL_ASSETS } from './lib/assets';
import {
  fetchDislikeStats,
  fetchHomeFeedByCategory,
  fetchSearchSuggestions,
  fetchSponsorSegments,
  fetchSubscriptionsFeed,
  fetchVideoComments,
  fetchVideoDetail,
  formatSavedDuration,
  looksLikeYouTubeUrl,
  resolveYouTubeUrl,
  searchYouTube,
  type VideoDetailResponse,
} from './lib/youtubeApi';
import type {
  AppView,
  ChannelSubscription,
  DislikeStats,
  HomeCategory,
  SponsorSegment,
  VideoChapter,
  VideoItem,
  YouTubeComment,
} from './types';

export default function App() {
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2800);
  }, []);

  const store = useProfilesStore(notify);
  const { activeProfile, activeBucket } = store;

  const [view, setView] = useState<AppView>('home');
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  // Search, Autocomplete & Home Feed state
  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);
  const [homeCategory, setHomeCategory] = useState<HomeCategory>('all');
  const [searchModeQuery, setSearchModeQuery] = useState<string | null>(null);
  const [feedVideos, setFeedVideos] = useState<VideoItem[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [resolvedChannel, setResolvedChannel] = useState<ChannelSubscription | null>(null);
  const [resolvedPlaylistTitle, setResolvedPlaylistTitle] = useState<string | null>(null);

  // Subscriptions RSS feed
  const [subFeedVideos, setSubFeedVideos] = useState<VideoItem[]>([]);
  const [subFeedLoading, setSubFeedLoading] = useState(false);
  const [channelUrlDraft, setChannelUrlDraft] = useState('');

  // Playlists view state
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>('watch-later');
  const [newPlaylistDraft, setNewPlaylistDraft] = useState('');

  // Active Watch & Player state
  const [activeVideo, setActiveVideo] = useState<VideoItem | null>(null);
  const [videoDetail, setVideoDetail] = useState<VideoDetailResponse | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [comments, setComments] = useState<YouTubeComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [sponsorSegments, setSponsorSegments] = useState<SponsorSegment[]>([]);
  const [totalSavedSec, setTotalSavedSec] = useState(0);
  const [dislikeStats, setDislikeStats] = useState<DislikeStats>({
    available: false,
    likes: 0,
    dislikes: 0,
    rating: 0,
    viewCount: 0,
  });
  const [queue, setQueue] = useState<VideoItem[]>([]);
  const [playbackRate, setPlaybackRate] = useState(activeProfile.defaultSpeed);
  const [loopVideo, setLoopVideo] = useState(false);
  const [autoplayNext, setAutoplayNext] = useState(true);
  const [abLoop, setAbLoop] = useState<{ a: number | null; b: number | null }>({ a: null, b: null });
  const [theaterMode, setTheaterMode] = useState(false);
  const [focusRemainingSec, setFocusRemainingSec] = useState<number | null>(null);

  const playerRef = useRef<UnifiedPlayerHandle | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const omniboxRef = useRef<HTMLFormElement | null>(null);

  // Sync default playback speed & focus timer whenever active profile changes
  useEffect(() => {
    setPlaybackRate(activeProfile.defaultSpeed);
    setFocusRemainingSec(
      activeProfile.focusTimerMinutes > 0 ? activeProfile.focusTimerMinutes * 60 : null
    );
  }, [activeProfile.id, activeProfile.defaultSpeed, activeProfile.focusTimerMinutes]);

  // Countdown Focus Timer while watching
  useEffect(() => {
    if (focusRemainingSec === null || !activeVideo) return;
    if (focusRemainingSec <= 0) {
      notify(`Timer Fokus ${activeProfile.name} selesai`);
      setFocusRemainingSec(null);
      return;
    }
    const timer = setInterval(() => {
      setFocusRemainingSec((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [focusRemainingSec, activeVideo, activeProfile.name, notify]);

  // Reset Home category & clear search mode when switching profile
  useEffect(() => {
    setHomeCategory('all');
    setSearchModeQuery(null);
  }, [activeProfile.id]);

  // Debounced live search autocomplete suggestions
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed.length < 2 || looksLikeYouTubeUrl(trimmed)) {
      setSuggestions([]);
      setActiveSuggestionIdx(-1);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void fetchSearchSuggestions(trimmed)
        .then((items) => {
          if (!cancelled) {
            setSuggestions(items);
            setActiveSuggestionIdx(-1);
          }
        })
        .catch(() => {
          if (!cancelled) setSuggestions([]);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchInput]);

  // Dismiss autocomplete on outside click
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (omniboxRef.current && !omniboxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const subscribedChannelIdsKey = useMemo(
    () =>
      activeBucket.subscriptions
        .map((s) => s.channelId)
        .filter((id) => /^UC[a-zA-Z0-9_-]{22}$/.test(id))
        .slice(0, 10)
        .join(','),
    [activeBucket.subscriptions]
  );

  // Load blended / categorized YouTube Home feed
  const loadCategoryFeed = useCallback(
    async (category: HomeCategory, topic: string, channelIdsKey: string, hideShorts: boolean) => {
      setFeedLoading(true);
      setFeedError(null);
      setResolvedChannel(null);
      setResolvedPlaylistTitle(null);
      setSearchModeQuery(null);
      try {
        const channelIds = channelIdsKey ? channelIdsKey.split(',') : [];
        const items = await fetchHomeFeedByCategory({
          category,
          topic,
          channelIds,
          hideShorts,
        });
        setFeedVideos(items);
      } catch (err) {
        setFeedError(err instanceof Error ? err.message : 'Gagal memuat video.');
      } finally {
        setFeedLoading(false);
      }
    },
    []
  );

  const runSearchQuery = useCallback(async (query: string, hideShorts: boolean) => {
    const clean = query.trim();
    if (!clean) return;
    setFeedLoading(true);
    setFeedError(null);
    setResolvedChannel(null);
    setResolvedPlaylistTitle(null);
    setSearchModeQuery(clean);
    setShowSuggestions(false);
    try {
      const items = await searchYouTube(clean, hideShorts);
      setFeedVideos(items);
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : 'Gagal mencari video.');
    } finally {
      setFeedLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategoryFeed(
      homeCategory,
      activeProfile.homeTopic,
      subscribedChannelIdsKey,
      activeProfile.hideShorts
    );
  }, [
    activeProfile.id,
    activeProfile.homeTopic,
    activeProfile.hideShorts,
    homeCategory,
    subscribedChannelIdsKey,
    loadCategoryFeed,
  ]);

  // Load Subscriptions RSS feed when opening subscriptions view
  useEffect(() => {
    if (view !== 'subscriptions') return;
    const realIds = activeBucket.subscriptions
      .map((s) => s.channelId)
      .filter((id) => /^UC[a-zA-Z0-9_-]{22}$/.test(id));
    if (realIds.length === 0) {
      setSubFeedVideos([]);
      return;
    }
    setSubFeedLoading(true);
    void fetchSubscriptionsFeed(realIds, activeProfile.hideShorts)
      .then(setSubFeedVideos)
      .finally(() => setSubFeedLoading(false));
  }, [view, activeBucket.subscriptions, activeProfile.hideShorts]);

  // Open a video in Watch Stage
  const openVideo = useCallback(
    async (video: VideoItem, customQueue?: VideoItem[]) => {
      setActiveVideo(video);
      setView('watch');
      setVideoLoading(true);
      setCommentsLoading(true);
      setComments([]);
      setAbLoop({ a: null, b: null });
      setTotalSavedSec(0);
      setSponsorSegments([]);
      setDislikeStats({ available: false, likes: 0, dislikes: 0, rating: 0, viewCount: 0 });
      if (customQueue) setQueue(customQueue);

      window.scrollTo({ top: 0, behavior: 'smooth' });

      const [detailRes, sbRes, rydRes, commentsRes] = await Promise.all([
        fetchVideoDetail(video.videoId, activeProfile.hideShorts).catch(() => null),
        activeProfile.sponsorBlockEnabled
          ? fetchSponsorSegments(video.videoId, activeProfile.sponsorCategories)
          : Promise.resolve([]),
        fetchDislikeStats(video.videoId),
        fetchVideoComments(video.videoId).catch(() => ({ comments: [], available: false })),
      ]);

      if (detailRes) {
        setVideoDetail(detailRes);
        setActiveVideo(detailRes.video);
      }
      setSponsorSegments(sbRes);
      setDislikeStats(rydRes);
      setComments(commentsRes.comments || []);
      setVideoLoading(false);
      setCommentsLoading(false);
    },
    [activeProfile.hideShorts, activeProfile.sponsorBlockEnabled, activeProfile.sponsorCategories]
  );

  // Refetch SponsorBlock segments live if user toggles categories while watching
  useEffect(() => {
    if (!activeVideo) return;
    if (!activeProfile.sponsorBlockEnabled) {
      setSponsorSegments([]);
      return;
    }
    void fetchSponsorSegments(activeVideo.videoId, activeProfile.sponsorCategories).then(
      setSponsorSegments
    );
  }, [activeVideo?.videoId, activeProfile.sponsorBlockEnabled, activeProfile.sponsorCategories]);

  // Handle Omnibox Search or Smart YouTube URL Paste
  const handleOmniboxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen =
      showSuggestions && activeSuggestionIdx >= 0 && suggestions[activeSuggestionIdx]
        ? suggestions[activeSuggestionIdx]
        : searchInput;
    const raw = chosen.trim();
    if (!raw) return;

    setShowSuggestions(false);
    setSearchInput(raw);

    if (looksLikeYouTubeUrl(raw) || /^[a-zA-Z0-9_-]{11}$/.test(raw)) {
      setFeedLoading(true);
      setFeedError(null);
      setSearchModeQuery(null);
      try {
        const resolved = await resolveYouTubeUrl(raw);
        if (resolved.type === 'video') {
          const placeholder: VideoItem = {
            videoId: resolved.videoId,
            title: 'Memuat video...',
            channelName: 'YouTube',
            channelId: '',
            channelUrl: '',
            thumbnail: `https://i.ytimg.com/vi/${resolved.videoId}/hqdefault.jpg`,
            durationSec: 0,
            durationLabel: '',
            views: 0,
            viewsLabel: '',
            publishedLabel: '',
            description: '',
            isShort: false,
          };
          setFeedLoading(false);
          void openVideo(placeholder);
          return;
        }
        if (resolved.type === 'playlist') {
          setResolvedChannel(null);
          setResolvedPlaylistTitle(`${resolved.title} · ${resolved.author}`);
          setFeedVideos(resolved.videos);
          setView('home');
          notify(`Playlist dimuat (${resolved.videos.length} video)`);
        } else if (resolved.type === 'channel') {
          setResolvedPlaylistTitle(null);
          setResolvedChannel(resolved.channel);
          setFeedVideos(resolved.videos);
          setView('home');
          notify(`Channel: ${resolved.channel.name}`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Tautan tidak valid';
        notify(message);
        setFeedError(message);
      } finally {
        setFeedLoading(false);
      }
      return;
    }

    setView('home');
    void runSearchQuery(raw, activeProfile.hideShorts);
  };

  // Global desktop keyboard shortcuts (T = Theater, I = Mini-Player, / = Search)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (typing) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key.toLowerCase() === 't' && view === 'watch') {
        setTheaterMode((v) => !v);
      } else if (e.key.toLowerCase() === 'i' && activeVideo) {
        setView((v) => (v === 'watch' ? 'home' : 'watch'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, activeVideo]);

  const watchLaterSet = useMemo(() => {
    const wl = activeBucket.playlists.find((p) => p.isWatchLater);
    return new Set((wl?.items || []).map((i) => i.videoId));
  }, [activeBucket.playlists]);

  const historyMap = useMemo(() => {
    const map = new Map<string, { lastPositionSec: number; durationSec: number; notes: typeof activeBucket.history[0]['notes'] }>();
    for (const h of activeBucket.history) {
      map.set(h.videoId, {
        lastPositionSec: h.lastPositionSec,
        durationSec: h.durationSec,
        notes: h.notes,
      });
    }
    return map;
  }, [activeBucket.history]);

  const activeHistoryEntry = activeVideo ? historyMap.get(activeVideo.videoId) : undefined;
  const isCurrentSubscribed = useMemo(() => {
    if (!activeVideo) return false;
    return activeBucket.subscriptions.some(
      (s) =>
        (activeVideo.channelId && s.channelId === activeVideo.channelId) ||
        s.name.toLowerCase() === activeVideo.channelName.toLowerCase()
    );
  }, [activeVideo, activeBucket.subscriptions]);

  const handleQuickSaveWatchLater = (video: VideoItem) => {
    const wl = activeBucket.playlists.find((p) => p.isWatchLater) || activeBucket.playlists[0];
    if (wl) void store.saveVideoToPlaylist(wl.id, video);
  };

  const playNextVideo = useCallback(() => {
    if (!activeVideo) return;
    if (queue.length > 0) {
      const idx = queue.findIndex((q) => q.videoId === activeVideo.videoId);
      if (idx >= 0 && idx + 1 < queue.length) {
        void openVideo(queue[idx + 1], queue);
        return;
      }
    }
    const nextUp = videoDetail?.related?.[0];
    if (nextUp) {
      void openVideo(nextUp);
    }
  }, [activeVideo, queue, videoDetail?.related, openVideo]);

  const handleVideoEnded = useCallback(() => {
    if (!autoplayNext) return;
    playNextVideo();
  }, [autoplayNext, playNextVideo]);

  const hasNextVideo = useMemo(() => {
    if (!activeVideo) return false;
    if (queue.length > 1) {
      const idx = queue.findIndex((q) => q.videoId === activeVideo.videoId);
      if (idx >= 0 && idx + 1 < queue.length) return true;
    }
    return (videoDetail?.related?.length ?? 0) > 0;
  }, [activeVideo, queue, videoDetail?.related]);

  const handleAddChannelByUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channelUrlDraft.trim()) return;
    try {
      const resolved = await resolveYouTubeUrl(channelUrlDraft.trim());
      if (resolved.type === 'channel') {
        await store.toggleSubscription(resolved.channel);
        setChannelUrlDraft('');
      } else {
        notify('Tempel tautan channel YouTube (mis. youtube.com/@handle)');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membaca channel');
    }
  };

  const selectedPlaylist =
    activeBucket.playlists.find((p) => p.id === selectedPlaylistId) || activeBucket.playlists[0];

  const navItems: Array<{ id: AppView; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Beranda', icon: <Compass className="w-5 h-5" /> },
    { id: 'subscriptions', label: 'Langganan', icon: <Tv className="w-5 h-5" /> },
    { id: 'playlists', label: 'Koleksi', icon: <ListVideo className="w-5 h-5" /> },
    { id: 'history', label: 'Riwayat', icon: <History className="w-5 h-5" /> },
    { id: 'extensions', label: 'Ekstensi', icon: <SlidersHorizontal className="w-5 h-5" /> },
  ];

  const chapters: VideoChapter[] = videoDetail?.chapters || [];
  const relatedVideos: VideoItem[] = videoDetail?.related || [];

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F4F4F5] flex flex-col">
      {/* Compact 3-Zone Top Bar (Height 56px, single-line controls) */}
      <header className="sticky top-0 z-30 h-14 bg-[#09090B]/92 backdrop-blur-md border-b border-[#26262C] px-3 sm:px-5 flex items-center justify-between gap-3 sm:gap-6">
        {/* Zone 1: Brand + Rail Toggle */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={store.toggleCompactRail}
            aria-label="Ubah lebar bilah samping"
            className="hidden lg:flex w-10 h-10 rounded-xl hover:bg-[#18181C] items-center justify-center text-[#A1A1AA] hover:text-white transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setView('home')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none"
          >
            <span className="w-7 h-7 rounded-lg bg-[var(--primary)] flex items-center justify-center shrink-0">
              <Play className="w-3.5 h-3.5 text-white fill-white ml-0.5" />
            </span>
            <span className="font-display text-[17px] font-bold tracking-tight text-white">
              VeloTube
            </span>
          </button>
        </div>

        {/* Zone 2: Unified Search, Live Autocomplete & Smart YouTube Link Omnibox */}
        <form ref={omniboxRef} onSubmit={handleOmniboxSubmit} className="relative flex-1 max-w-xl">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchInput}
              onFocus={() => setShowSuggestions(true)}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setShowSuggestions(true);
              }}
              onKeyDown={(e) => {
                if (!showSuggestions || suggestions.length === 0) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveSuggestionIdx((i) => (i + 1) % suggestions.length);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveSuggestionIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
                } else if (e.key === 'Escape') {
                  setShowSuggestions(false);
                }
              }}
              placeholder="Cari YouTube atau tempel link..."
              autoComplete="off"
              className="w-full h-10 pl-10 pr-9 rounded-full bg-[#121215] border border-[#26262C] focus:border-[var(--primary)] text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none transition-colors"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setSuggestions([]);
                  setShowSuggestions(false);
                }}
                aria-label="Bersihkan pencarian"
                className="absolute right-2.5 w-6 h-6 rounded-full hover:bg-[#26262C] flex items-center justify-center text-[#A1A1AA]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-12 z-40 rounded-2xl bg-[#121215] border border-[#26262C] py-1.5 shadow-2xl overflow-hidden">
              {suggestions.map((item, idx) => {
                const highlighted = idx === activeSuggestionIdx;
                return (
                  <button
                    key={item}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setSearchInput(item);
                      setShowSuggestions(false);
                      setView('home');
                      void runSearchQuery(item, activeProfile.hideShorts);
                    }}
                    className={`w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-sm transition-colors ${
                      highlighted
                        ? 'bg-[#18181C] text-white'
                        : 'text-[#D4D4D8] hover:bg-[#18181C] hover:text-white'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                    <span className="truncate">{item}</span>
                  </button>
                );
              })}
            </div>
          )}
        </form>

        {/* Zone 3: Single Primary Action Cluster (Install App / Active Profile Avatar) */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallTrigger compact />
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            title={`Profil aktif: ${activeProfile.name} (Klik untuk ganti)`}
            className="relative w-10 h-10 rounded-xl overflow-hidden border border-[var(--primary)] shrink-0 transition-transform active:scale-95"
          >
            <img
              src={VISUAL_ASSETS.avatars[activeProfile.avatarKey]}
              alt={activeProfile.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </button>
        </div>
      </header>

      {/* Main Workspace Container */}
      <div className="flex-1 flex min-h-0">
        {/* Desktop Visual Left Rail (Art Avatars + Icon Navigation + Cloud Auth) */}
        <aside
          className={`hidden lg:flex flex-col justify-between sticky top-14 h-[calc(100vh-3.5rem)] border-r border-[#26262C] bg-[#09090B] py-3 transition-[width] duration-150 shrink-0 ${
            store.compactRail ? 'w-[74px] px-2.5' : 'w-[216px] px-3'
          }`}
        >
          <div className="space-y-4 overflow-y-auto">
            {/* Instant Multi-Profile Visual Switcher */}
            <div className="space-y-1.5">
              {!store.compactRail && (
                <div className="flex items-center justify-between px-2 pb-1">
                  <span className="text-[11px] font-medium text-[#71717A]">Profil Cepat</span>
                  <button
                    type="button"
                    onClick={() => setProfileModalOpen(true)}
                    aria-label="Tambah profil"
                    className="w-6 h-6 rounded-md hover:bg-[#18181C] text-[#A1A1AA] hover:text-white flex items-center justify-center"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="space-y-1">
                {store.profiles.map((prof, idx) => {
                  const isActive = prof.id === activeProfile.id;
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => store.switchProfile(prof.id)}
                      title={`${prof.name} (Alt+${idx + 1})`}
                      className={`w-full flex items-center gap-2.5 p-1.5 rounded-xl transition-colors ${
                        store.compactRail ? 'justify-center' : ''
                      } ${
                        isActive
                          ? 'bg-[#18181C] text-white ring-1 ring-[var(--primary)]/75'
                          : 'text-[#A1A1AA] hover:bg-[#121215] hover:text-[#F4F4F5]'
                      }`}
                    >
                      <img
                        src={VISUAL_ASSETS.avatars[prof.avatarKey]}
                        alt={prof.name}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-lg object-cover shrink-0"
                      />
                      {!store.compactRail && (
                        <>
                          <span className="text-[13px] font-medium truncate flex-1 text-left">
                            {prof.name}
                          </span>
                          <span className="text-[10px] font-mono-num text-[#71717A]">
                            ^{idx + 1}
                          </span>
                        </>
                      )}
                    </button>
                  );
                })}
                {store.compactRail && (
                  <button
                    type="button"
                    onClick={() => setProfileModalOpen(true)}
                    title="Tambah / Kelola Profil"
                    className="w-full h-10 rounded-xl border border-dashed border-[#26262C] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="h-px bg-[#26262C]" />

            {/* Clean Navigation Links */}
            <nav className="space-y-1">
              {navItems.map((item) => {
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setView(item.id)}
                    title={item.label}
                    className={`w-full h-10 px-2.5 rounded-xl flex items-center gap-3 text-[13px] font-medium transition-colors whitespace-nowrap ${
                      store.compactRail ? 'justify-center px-0' : ''
                    } ${
                      active
                        ? 'bg-[var(--primary)] text-white'
                        : 'text-[#A1A1AA] hover:bg-[#121215] hover:text-[#F4F4F5]'
                    }`}
                  >
                    {item.icon}
                    {!store.compactRail && <span>{item.label}</span>}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Bottom Cloud Sync Auth */}
          <div className="pt-3 border-t border-[#26262C] space-y-2">
            {store.user ? (
              <div className={`flex items-center gap-2 ${store.compactRail ? 'justify-center' : 'px-1.5'}`}>
                <div className="w-8 h-8 rounded-full overflow-hidden bg-[#18181C] border border-[#16A34A]/60 shrink-0 flex items-center justify-center">
                  {store.user.photoURL ? (
                    <img
                      src={store.user.photoURL}
                      alt={store.user.displayName || 'User'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Cloud className="w-4 h-4 text-[#4ADE80]" />
                  )}
                </div>
                {!store.compactRail && (
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-[#F4F4F5] truncate">
                      {store.user.displayName || 'Cloud Aktif'}
                    </p>
                    <p className="text-[10px] text-[#4ADE80]">
                      {store.syncing ? 'Menyinkronkan...' : 'Tersinkron'}
                    </p>
                  </div>
                )}
                {!store.compactRail && (
                  <button
                    type="button"
                    onClick={store.logout}
                    title="Keluar Cloud"
                    className="w-8 h-8 rounded-lg hover:bg-[#18181C] text-[#A1A1AA] hover:text-white flex items-center justify-center shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={store.signInWithGoogle}
                title="Sinkronkan Cloud dengan Google"
                className={`w-full h-10 rounded-xl bg-[#121215] hover:bg-[#18181C] border border-[#26262C] text-xs font-medium text-[#F4F4F5] flex items-center justify-center gap-2 transition-colors whitespace-nowrap`}
              >
                <CloudOff className="w-4 h-4 text-[var(--primary)] shrink-0" />
                {!store.compactRail && <span>Sinkron Cloud</span>}
              </button>
            )}
          </div>
        </aside>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 min-w-0 px-3 sm:px-5 lg:px-6 pt-4 pb-24 lg:pb-10">
          {/* PERSISTENT WATCH STAGE + FLOATING MINI-PLAYER (Single mounted player = zero playback drop) */}
          {activeVideo && (
            <section className={view === 'watch' ? 'block' : 'contents'}>
              <div
                className={
                  view === 'watch'
                    ? `mx-auto max-w-[1460px] flex flex-col ${
                        theaterMode || activeProfile.hideRelated ? '' : 'lg:flex-row'
                      } gap-6`
                    : 'contents'
                }
              >
                {/* Left Primary Watch Column */}
                <div className={view === 'watch' ? 'flex-1 min-w-0' : 'contents'}>
                  <UnifiedPlayer
                    ref={playerRef}
                    video={activeVideo}
                    streamUrl={videoDetail?.playback.streamUrl || null}
                    audioUrl={videoDetail?.playback.audioUrl || null}
                    qualities={videoDetail?.playback.qualities || []}
                    subtitles={videoDetail?.playback.subtitles || []}
                    adFreeStreamPreferred={activeProfile.adFreeStreamPreferred}
                    segments={sponsorSegments}
                    sponsorBlockEnabled={activeProfile.sponsorBlockEnabled}
                    playbackRate={playbackRate}
                    loopVideo={loopVideo}
                    autoplayNext={autoplayNext}
                    hasNextVideo={hasNextVideo}
                    abLoop={abLoop}
                    audioMode={activeProfile.audioMode}
                    ambilightEnabled={activeProfile.ambilightEnabled}
                    theaterMode={theaterMode}
                    isMini={view !== 'watch'}
                    initialStartSec={activeHistoryEntry?.lastPositionSec || 0}
                    onExpandFromMini={() => setView('watch')}
                    onCloseMini={() => setActiveVideo(null)}
                    onToggleTheater={() => setTheaterMode((v) => !v)}
                    onToggleAudioMode={() =>
                      store.updateProfileExtensions({ audioMode: !activeProfile.audioMode })
                    }
                    onToggleAutoplay={() => {
                      setAutoplayNext((v) => {
                        notify(!v ? 'Autoplay aktif' : 'Autoplay nonaktif');
                        return !v;
                      });
                    }}
                    onNextVideo={playNextVideo}
                    onTimeSync={(pos, dur) => store.recordWatchHistory(activeVideo, pos, dur)}
                    onVideoEnded={handleVideoEnded}
                    onSponsorSkipped={(_seg, saved) => {
                      setTotalSavedSec((prev) => prev + saved);
                      store.recordSponsorSaved(saved);
                    }}
                  />

                  {view === 'watch' && (
                    <WatchDetailsPanel
                      video={activeVideo}
                      chapters={chapters}
                      channelMeta={videoDetail?.channelMeta || { avatar: null, subscriberCount: null }}
                      dislikes={dislikeStats}
                      segments={sponsorSegments}
                      comments={comments}
                      commentsLoading={commentsLoading}
                      totalSavedSec={totalSavedSec}
                      profile={activeProfile}
                      isSubscribed={isCurrentSubscribed}
                      playlists={activeBucket.playlists}
                      notes={activeHistoryEntry?.notes || []}
                      playbackRate={playbackRate}
                      loopVideo={loopVideo}
                      abLoop={abLoop}
                      focusRemainingSec={focusRemainingSec}
                      onToggleSubscribe={store.toggleSubscription}
                      onSaveToPlaylist={store.saveVideoToPlaylist}
                      onCreatePlaylist={store.createPlaylist}
                      onChangeSpeed={(rate) => setPlaybackRate(rate)}
                      onToggleLoop={() => setLoopVideo((v) => !v)}
                      onSetLoopA={() => {
                        const now = playerRef.current?.getCurrentTime() || 0;
                        setAbLoop((prev) => ({ a: now, b: prev.b && prev.b > now ? prev.b : null }));
                        notify('Titik A ditandai');
                      }}
                      onSetLoopB={() => {
                        const now = playerRef.current?.getCurrentTime() || 0;
                        setAbLoop((prev) => ({ a: prev.a ?? 0, b: now > (prev.a ?? 0) ? now : (prev.a ?? 0) + 5 }));
                        notify('A-B Loop aktif');
                      }}
                      onClearAB={() => {
                        setAbLoop({ a: null, b: null });
                        notify('A-B Loop dihapus');
                      }}
                      onToggleSponsorBlock={() =>
                        store.updateProfileExtensions({
                          sponsorBlockEnabled: !activeProfile.sponsorBlockEnabled,
                        })
                      }
                      onToggleAudioMode={() =>
                        store.updateProfileExtensions({ audioMode: !activeProfile.audioMode })
                      }
                      onToggleAmbilight={() =>
                        store.updateProfileExtensions({
                          ambilightEnabled: !activeProfile.ambilightEnabled,
                        })
                      }
                      onEnterMiniPlayer={() => setView('home')}
                      onSeekTo={(sec) => playerRef.current?.seekTo(sec)}
                      onCopyTimestampLink={() => {
                        const sec = Math.floor(playerRef.current?.getCurrentTime() || 0);
                        const shareUrl = `https://youtu.be/${activeVideo.videoId}${sec > 0 ? `?t=${sec}` : ''}`;
                        void navigator.clipboard?.writeText(shareUrl);
                        notify('Tautan timestamp disalin');
                      }}
                      onAddNote={(text) => {
                        const now = playerRef.current?.getCurrentTime() || 0;
                        void store.addTimestampNote(activeVideo, now, text);
                      }}
                      onRemoveNote={(noteId) => void store.removeTimestampNote(activeVideo.videoId, noteId)}
                    />
                  )}
                </div>

                {/* Right YouTube Authentic Secondary Rail (Playlist Queue + Up Next) */}
                {view === 'watch' && !activeProfile.hideRelated && (
                  <aside
                    className={`w-full ${
                      theaterMode ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3' : 'lg:w-[360px] xl:w-[390px] shrink-0 space-y-4'
                    }`}
                  >
                    {/* Active Playlist Queue Panel */}
                    {queue.length > 1 && (
                      <div className="rounded-2xl bg-[#121215] border border-[#26262C] overflow-hidden">
                        <div className="px-3.5 py-2.5 border-b border-[#26262C] flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#F4F4F5]">Antrean Putar</span>
                          <span className="text-[11px] font-mono-num text-[#A1A1AA]">
                            {queue.findIndex((q) => q.videoId === activeVideo.videoId) + 1}/{queue.length}
                          </span>
                        </div>
                        <div className="max-h-72 overflow-y-auto p-1.5 space-y-1">
                          {queue.map((item) => (
                            <VideoCard
                              key={item.videoId}
                              video={item}
                              compact
                              active={item.videoId === activeVideo.videoId}
                              onSelect={(v) => void openVideo(v, queue)}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Related / Up Next Videos */}
                    <div className={theaterMode ? 'contents' : 'space-y-1.5'}>
                      {!theaterMode && (
                        <h2 className="px-1.5 text-xs font-semibold text-[#A1A1AA]">Berikutnya</h2>
                      )}
                      {videoLoading && relatedVideos.length === 0 ? (
                        <div className="space-y-2.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <div key={n} className="flex gap-2.5 p-1.5 animate-pulse">
                              <div className="w-40 aspect-video rounded-lg bg-[#18181C] shrink-0" />
                              <div className="flex-1 space-y-2 py-1">
                                <div className="h-3.5 bg-[#18181C] rounded w-5/6" />
                                <div className="h-3 bg-[#18181C] rounded w-1/2" />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        relatedVideos.map((rel) => (
                          <VideoCard
                            key={rel.videoId}
                            video={rel}
                            compact={!theaterMode}
                            onSelect={(v) => void openVideo(v)}
                          />
                        ))
                      )}
                    </div>
                  </aside>
                )}
              </div>
            </section>
          )}

          {/* VIEW 1: HOME / POSTER-WALL SEARCH FEED */}
          {view === 'home' && (
            <div className="mx-auto max-w-[1440px] space-y-5">
              {/* Visual-First Cinema Hero Banner (Minimal Copy) */}
              <div className="relative rounded-2xl overflow-hidden border border-[#26262C] min-h-[124px] sm:min-h-[144px] flex flex-col justify-end p-4 sm:p-5">
                <img
                  src={VISUAL_ASSETS.heroBackdrop}
                  alt="VeloTube Cinema Stage"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-70"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/55 to-transparent" />

                <div className="relative z-10 flex flex-wrap items-end justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={VISUAL_ASSETS.avatars[activeProfile.avatarKey]}
                      alt={activeProfile.name}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl object-cover border border-white/15"
                    />
                    <div>
                      <h1 className="font-display text-lg sm:text-xl font-bold text-white">
                        {resolvedChannel
                          ? resolvedChannel.name
                          : resolvedPlaylistTitle ||
                            (searchModeQuery ? `Hasil: ${searchModeQuery}` : activeProfile.name)}
                      </h1>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
                        {activeProfile.sponsorBlockEnabled && (
                          <span className="inline-flex items-center gap-1 text-[#4ADE80]">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            SponsorBlock
                          </span>
                        )}
                        {activeProfile.sponsorSkippedSec > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num text-[#4ADE80]">
                              Hemat {formatSavedDuration(activeProfile.sponsorSkippedSec)}
                            </span>
                          </>
                        )}
                        {activeProfile.hideShorts && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Tanpa Shorts</span>
                          </>
                        )}
                        {activeProfile.audioMode && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Mode Audio</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Contextual Channel Subscribe / Playlist Play All / Reset Search */}
                  {resolvedChannel ? (
                    <button
                      type="button"
                      onClick={() => void store.toggleSubscription(resolvedChannel)}
                      className="h-10 px-4 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                      {activeBucket.subscriptions.some((s) => s.channelId === resolvedChannel.channelId)
                        ? 'Langganan Aktif'
                        : 'Subscribe Channel'}
                    </button>
                  ) : resolvedPlaylistTitle && feedVideos.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => void openVideo(feedVideos[0], feedVideos)}
                      className="h-10 px-4 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-white" />
                      Putar Semua
                    </button>
                  ) : searchModeQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput('');
                        void loadCategoryFeed(
                          homeCategory,
                          activeProfile.homeTopic,
                          subscribedChannelIdsKey,
                          activeProfile.hideShorts
                        );
                      }}
                      className="h-9 px-3.5 rounded-xl bg-black/65 hover:bg-[#18181C] border border-white/15 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors"
                    >
                      Kembali ke Beranda
                    </button>
                  ) : null}
                </div>
              </div>

              {/* YouTube-Style Home Category Tabs (Blended Untuk Anda + Trending ID + Live + etc.) */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {HOME_CATEGORIES.map((cat) => {
                  const active = !searchModeQuery && !resolvedChannel && !resolvedPlaylistTitle && homeCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSearchInput('');
                        if (homeCategory === cat.id && (searchModeQuery || resolvedChannel || resolvedPlaylistTitle)) {
                          void loadCategoryFeed(
                            cat.id,
                            activeProfile.homeTopic,
                            subscribedChannelIdsKey,
                            activeProfile.hideShorts
                          );
                        } else {
                          setHomeCategory(cat.id);
                        }
                      }}
                      className={`h-9 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'bg-[var(--primary)] text-white'
                          : 'bg-[#121215] border border-[#26262C] text-[#A1A1AA] hover:text-white hover:bg-[#18181C]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Error State */}
              {feedError && (
                <div className="rounded-xl bg-[#121215] border border-[var(--primary)]/40 p-4 flex items-center justify-between gap-3 text-sm">
                  <span className="text-[#F4F4F5]">{feedError}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void loadCategoryFeed(
                        homeCategory,
                        activeProfile.homeTopic,
                        subscribedChannelIdsKey,
                        activeProfile.hideShorts
                      )
                    }
                    className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold shrink-0"
                  >
                    Coba Lagi
                  </button>
                </div>
              )}

              {/* 16:9 Poster-Wall Video Grid */}
              {feedLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-6">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="space-y-2.5 animate-pulse">
                      <div className="aspect-video w-full rounded-xl bg-[#121215]" />
                      <div className="h-4 bg-[#121215] rounded w-11/12" />
                      <div className="h-3 bg-[#121215] rounded w-2/3" />
                    </div>
                  ))}
                </div>
              ) : feedVideos.length === 0 ? (
                <div className="rounded-2xl bg-[#121215] border border-[#26262C] p-10 text-center space-y-3">
                  <p className="text-sm text-[#A1A1AA]">Tidak ada video ditemukan.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setHomeCategory('all');
                      void loadCategoryFeed(
                        'all',
                        activeProfile.homeTopic,
                        subscribedChannelIdsKey,
                        activeProfile.hideShorts
                      );
                    }}
                    className="h-10 px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold"
                  >
                    Muat Beranda
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-6">
                  {feedVideos.map((vid) => {
                    const h = historyMap.get(vid.videoId);
                    const pct =
                      h && h.durationSec > 0 ? Math.round((h.lastPositionSec / h.durationSec) * 100) : undefined;
                    return (
                      <VideoCard
                        key={vid.videoId}
                        video={vid}
                        onSelect={(v) => void openVideo(v)}
                        onQuickSave={handleQuickSaveWatchLater}
                        isSaved={watchLaterSet.has(vid.videoId)}
                        progressPercent={pct}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* VIEW 2: SUBSCRIPTIONS */}
          {view === 'subscriptions' && (
            <div className="mx-auto max-w-[1440px] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="font-display text-lg font-bold text-white">
                  Langganan · {activeProfile.name}
                </h1>
                <form onSubmit={handleAddChannelByUrl} className="flex gap-2 w-full sm:w-auto">
                  <input
                    type="text"
                    value={channelUrlDraft}
                    onChange={(e) => setChannelUrlDraft(e.target.value)}
                    placeholder="Tempel link channel (youtube.com/@...)"
                    className="flex-1 sm:w-72 h-10 px-3.5 rounded-xl bg-[#121215] border border-[#26262C] text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-[var(--primary)]"
                  />
                  <button
                    type="submit"
                    className="h-10 px-4 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold shrink-0"
                  >
                    Tambah
                  </button>
                </form>
              </div>

              {activeBucket.subscriptions.length === 0 ? (
                <div className="rounded-2xl bg-[#121215] border border-[#26262C] p-10 text-center space-y-2">
                  <Tv className="w-8 h-8 text-[#71717A] mx-auto" />
                  <p className="text-sm font-medium text-[#F4F4F5]">Belum ada channel di profil {activeProfile.name}</p>
                  <p className="text-xs text-[#A1A1AA]">
                    Klik Subscribe saat menonton atau tempel tautan channel di atas.
                  </p>
                </div>
              ) : (
                <>
                  {/* Subscribed Channels Visual Strip */}
                  <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                    {activeBucket.subscriptions.map((ch) => (
                      <div
                        key={ch.channelId}
                        className="flex items-center gap-2.5 pl-2 pr-2.5 py-2 rounded-xl bg-[#121215] border border-[#26262C] shrink-0"
                      >
                        <div className="w-8 h-8 rounded-full overflow-hidden bg-[#18181C] flex items-center justify-center text-xs font-semibold">
                          {ch.thumbnail ? (
                            <img
                              src={ch.thumbnail}
                              alt={ch.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            ch.name.slice(0, 1).toUpperCase()
                          )}
                        </div>
                        <span className="text-xs font-medium text-[#F4F4F5] max-w-[140px] truncate">
                          {ch.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => void store.toggleSubscription(ch)}
                          aria-label={`Hapus ${ch.name}`}
                          className="p-1 text-[#71717A] hover:text-[var(--primary)]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Latest Uploads from Subscribed Channels */}
                  {subFeedLoading ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {[1, 2, 3, 4].map((n) => (
                        <div key={n} className="aspect-video rounded-xl bg-[#121215] animate-pulse" />
                      ))}
                    </div>
                  ) : subFeedVideos.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-6">
                      {subFeedVideos.map((v) => (
                        <VideoCard
                          key={v.videoId}
                          video={v}
                          onSelect={(vid) => void openVideo(vid)}
                          onQuickSave={handleQuickSaveWatchLater}
                          isSaved={watchLaterSet.has(v.videoId)}
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#A1A1AA]">
                      Video terbaru channel akan tampil otomatis saat channel memiliki ID RSS resmi.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/* VIEW 3: PLAYLISTS & WATCH LATER */}
          {view === 'playlists' && (
            <div className="mx-auto max-w-[1440px] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                  {activeBucket.playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => setSelectedPlaylistId(pl.id)}
                      className={`h-10 px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
                        selectedPlaylist?.id === pl.id
                          ? 'bg-[var(--primary)] text-white'
                          : 'bg-[#121215] border border-[#26262C] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      <span>{pl.name}</span>
                      <span className="font-mono-num opacity-80">{pl.items.length}</span>
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newPlaylistDraft.trim()) return;
                    void store.createPlaylist(newPlaylistDraft);
                    setNewPlaylistDraft('');
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={newPlaylistDraft}
                    onChange={(e) => setNewPlaylistDraft(e.target.value)}
                    placeholder="Playlist baru..."
                    maxLength={60}
                    className="w-44 h-10 px-3 rounded-xl bg-[#121215] border border-[#26262C] text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-[var(--primary)]"
                  />
                  <button
                    type="submit"
                    className="h-10 px-3.5 rounded-xl bg-[#18181C] hover:bg-[#222228] border border-[#26262C] text-xs font-medium text-white"
                  >
                    Buat
                  </button>
                </form>
              </div>

              {selectedPlaylist && selectedPlaylist.items.length > 0 ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold text-white">
                      {selectedPlaylist.name}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        const queueVids: VideoItem[] = selectedPlaylist.items.map((i) => ({
                          ...i,
                          channelUrl: '',
                          views: 0,
                          viewsLabel: '',
                          publishedLabel: '',
                          description: '',
                          isShort: false,
                        }));
                        void openVideo(queueVids[0], queueVids);
                      }}
                      className="h-9 px-4 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5 fill-white" />
                      Putar Semua
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-6">
                    {selectedPlaylist.items.map((item) => {
                      const vItem: VideoItem = {
                        ...item,
                        channelUrl: '',
                        views: 0,
                        viewsLabel: '',
                        publishedLabel: '',
                        description: '',
                        isShort: false,
                      };
                      return (
                        <VideoCard
                          key={item.videoId}
                          video={vItem}
                          isSaved
                          onQuickSave={(v) => void store.saveVideoToPlaylist(selectedPlaylist.id, v)}
                          onSelect={(v) => void openVideo(v)}
                        />
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-[#121215] border border-[#26262C] p-10 text-center space-y-2">
                  <Bookmark className="w-8 h-8 text-[#71717A] mx-auto" />
                  <p className="text-sm font-medium text-[#F4F4F5]">Koleksi masih kosong</p>
                  <p className="text-xs text-[#A1A1AA]">
                    Simpan video favorit ke profil {activeProfile.name} agar mudah diputar ulang.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* VIEW 4: WATCH HISTORY (WITH RESUME PROGRESS) */}
          {view === 'history' && (
            <div className="mx-auto max-w-[1440px] space-y-5">
              <div className="flex items-center justify-between">
                <h1 className="font-display text-lg font-bold text-white">
                  Riwayat · {activeProfile.name}
                </h1>
                <span className="text-xs font-mono-num text-[#A1A1AA]">
                  {activeBucket.history.length} video
                </span>
              </div>

              {activeBucket.history.length === 0 ? (
                <div className="rounded-2xl bg-[#121215] border border-[#26262C] p-10 text-center space-y-2">
                  <History className="w-8 h-8 text-[#71717A] mx-auto" />
                  <p className="text-sm font-medium text-[#F4F4F5]">Belum ada riwayat tontonan</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-6">
                  {activeBucket.history.map((h) => {
                    const pct = h.durationSec > 0 ? Math.round((h.lastPositionSec / h.durationSec) * 100) : 0;
                    const vItem: VideoItem = {
                      videoId: h.videoId,
                      title: h.title,
                      channelName: h.channelName,
                      channelId: h.channelId,
                      channelUrl: '',
                      thumbnail: h.thumbnail,
                      durationSec: h.durationSec,
                      durationLabel: '',
                      views: 0,
                      viewsLabel: '',
                      publishedLabel: '',
                      description: '',
                      isShort: false,
                    };
                    return (
                      <div key={h.videoId} className="relative group">
                        <VideoCard
                          video={vItem}
                          progressPercent={pct}
                          onSelect={(v) => void openVideo(v)}
                        />
                        <button
                          type="button"
                          onClick={() => void store.removeHistoryEntry(h.videoId)}
                          aria-label="Hapus dari riwayat"
                          className="absolute top-2 left-2 w-8 h-8 rounded-lg bg-black/80 hover:bg-[var(--primary)] text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* VIEW 5: PER-PROFILE VISUAL EXTENSION DECK */}
          {view === 'extensions' && (
            <div className="mx-auto max-w-4xl space-y-6">
              <ExtensionsDeck
                profile={activeProfile}
                onUpdate={store.updateProfileExtensions}
              />

              {/* Mobile Cloud Sync & App Install Card */}
              <div className="lg:hidden rounded-2xl bg-[#121215] border border-[#26262C] p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#18181C] flex items-center justify-center shrink-0">
                    {store.user ? (
                      <Cloud className="w-5 h-5 text-[#4ADE80]" />
                    ) : (
                      <CloudOff className="w-5 h-5 text-[var(--primary)]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      {store.user ? store.user.displayName || 'Cloud Aktif' : 'Sinkron Cloud'}
                    </p>
                    <p className="text-xs text-[#A1A1AA]">
                      {store.user ? 'Tersinkron antar perangkat' : 'Masuk Google untuk backup profil'}
                    </p>
                  </div>
                </div>
                {store.user ? (
                  <button
                    type="button"
                    onClick={store.logout}
                    className="h-10 px-3.5 rounded-xl bg-[#18181C] text-xs font-medium text-[#F4F4F5] shrink-0"
                  >
                    Keluar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={store.signInWithGoogle}
                    className="h-10 px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold shrink-0"
                  >
                    Masuk
                  </button>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Android Mobile Bottom Thumb Navigation Bar (≤15% sticky height cap, 44px+ hitboxes) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#09090B]/95 backdrop-blur-md border-t border-[#26262C] pb-safe">
        <div className="grid grid-cols-5 items-center h-[60px]">
          {(
            [
              { id: 'home', label: 'Beranda', icon: <Compass className="w-5 h-5" /> },
              { id: 'subscriptions', label: 'Channel', icon: <Tv className="w-5 h-5" /> },
              { id: 'playlists', label: 'Koleksi', icon: <ListVideo className="w-5 h-5" /> },
              { id: 'extensions', label: 'Ekstensi', icon: <SlidersHorizontal className="w-5 h-5" /> },
            ] as Array<{ id: AppView; label: string; icon: React.ReactNode }>
          ).map((tab) => {
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setView(tab.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-[var(--primary)]' : 'text-[#A1A1AA]'
                }`}
              >
                {tab.icon}
                <span className="text-[10px] font-medium tracking-tight">{tab.label}</span>
              </button>
            );
          })}

          {/* Mobile 1-Tap Profile Switcher Button */}
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            className="min-h-[48px] flex flex-col items-center justify-center gap-1 text-[#F4F4F5]"
          >
            <img
              src={VISUAL_ASSETS.avatars[activeProfile.avatarKey]}
              alt={activeProfile.name}
              referrerPolicy="no-referrer"
              className="w-6 h-6 rounded-md object-cover ring-1 ring-[var(--primary)]"
            />
            <span className="text-[10px] font-medium tracking-tight max-w-[56px] truncate">
              {activeProfile.name}
            </span>
          </button>
        </div>
      </nav>

      {/* Profile Switcher / Editor / JSON Backup Modal & Bottom Sheet */}
      <ProfileModal
        open={profileModalOpen}
        profiles={store.profiles}
        activeProfileId={activeProfile.id}
        onClose={() => setProfileModalOpen(false)}
        onSwitch={store.switchProfile}
        onCreate={(input) => void store.createProfile(input)}
        onEdit={(id, patch) => void store.updateProfileMeta(id, patch)}
        onDelete={(id) => void store.deleteProfile(id)}
        onExportJson={store.exportProfilesJson}
        onImportJson={store.importProfilesJson}
      />

      {/* Compact Toast Feedback */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-[#18181C] border border-[#3F3F46] text-xs font-medium text-[#F4F4F5] shadow-2xl whitespace-nowrap">
          {toast}
        </div>
      )}

      <OfflineBanner />
    </div>
  );
}
