import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  FastForward,
  Headphones,
  Maximize,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  ShieldCheck,
  SkipForward,
  Subtitles,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { VISUAL_ASSETS } from '../lib/assets';
import { formatTime, SPONSOR_CATEGORY_META } from '../lib/youtubeApi';
import type { SponsorSegment, SubtitleTrack, VideoItem, VideoQualityOption } from '../types';

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        config: Record<string, unknown>
      ) => YTPlayerInstance;
      PlayerState: {
        UNSTARTED: number;
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  loadVideoById: (args: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  setPlaybackRate: (rate: number) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  getPlayerState: () => number;
  loadModule?: (mod: string) => void;
  unloadModule?: (mod: string) => void;
  setOption?: (mod: string, option: string, value: unknown) => void;
  destroy: () => void;
}

export interface UnifiedPlayerHandle {
  seekTo: (sec: number) => void;
  togglePlay: () => void;
  getCurrentTime: () => number;
}

interface UnifiedPlayerProps {
  video: VideoItem;
  streamUrl: string | null;
  audioUrl: string | null;
  qualities: VideoQualityOption[];
  subtitles: SubtitleTrack[];
  adFreeStreamPreferred: boolean;
  segments: SponsorSegment[];
  sponsorBlockEnabled: boolean;
  playbackRate: number;
  loopVideo: boolean;
  autoplayNext: boolean;
  hasNextVideo: boolean;
  abLoop: { a: number | null; b: number | null };
  audioMode: boolean;
  ambilightEnabled: boolean;
  theaterMode: boolean;
  isMini: boolean;
  initialStartSec?: number;
  onExpandFromMini: () => void;
  onCloseMini: () => void;
  onToggleTheater: () => void;
  onToggleAudioMode: () => void;
  onToggleAutoplay: () => void;
  onNextVideo: () => void;
  onTimeSync: (currentSec: number, durationSec: number) => void;
  onVideoEnded: () => void;
  onSponsorSkipped: (segment: SponsorSegment, savedSec: number) => void;
}

let ytApiPromise: Promise<void> | null = null;
function loadYouTubeIframeAPI(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

export const UnifiedPlayer = React.forwardRef<UnifiedPlayerHandle, UnifiedPlayerProps>(
  (
    {
      video,
      streamUrl,
      audioUrl,
      qualities,
      subtitles,
      adFreeStreamPreferred,
      segments,
      sponsorBlockEnabled,
      playbackRate,
      loopVideo,
      autoplayNext,
      hasNextVideo,
      abLoop,
      audioMode,
      ambilightEnabled,
      theaterMode,
      isMini,
      initialStartSec = 0,
      onExpandFromMini,
      onCloseMini,
      onToggleTheater,
      onToggleAudioMode,
      onToggleAutoplay,
      onNextVideo,
      onTimeSync,
      onVideoEnded,
      onSponsorSkipped,
    },
    ref
  ) => {
    const [useDirectStream, setUseDirectStream] = useState(false);
    const [streamFailed, setStreamFailed] = useState(false);
    const [selectedQualityUrl, setSelectedQualityUrl] = useState<string | null>(null);
    const [ccEnabled, setCcEnabled] = useState(false);
    const [volume, setVolume] = useState(100);
    const [brightness, setBrightness] = useState(100);
    const [showQualityMenu, setShowQualityMenu] = useState(false);
    const [showDisplaySliders, setShowDisplaySliders] = useState(false);

    const [isPlaying, setIsPlaying] = useState(true);
    const [isMuted, setIsMuted] = useState(false);
    const [currentTime, setCurrentTime] = useState(initialStartSec);
    const [duration, setDuration] = useState(video.durationSec || 0);
    const [lastSkipped, setLastSkipped] = useState<SponsorSegment | null>(null);
    const [gestureFeedback, setGestureFeedback] = useState<{ side: 'left' | 'right'; text: string } | null>(null);

    const stageContainerRef = useRef<HTMLDivElement | null>(null);
    const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
    const ytHostRef = useRef<HTMLDivElement | null>(null);
    const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
    const ytReadyRef = useRef(false);
    const undoneUuidsRef = useRef<Set<string>>(new Set());
    const lastSyncReportRef = useRef(0);
    const skipToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const gestureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastTapRef = useRef<{ side: 'left' | 'right'; at: number }>({ side: 'left', at: 0 });
    const pendingResumeSecRef = useRef<number | null>(null);

    const activeDirectSrc = audioMode ? audioUrl || streamUrl : selectedQualityUrl || streamUrl;
    const activeQualityLabel =
      qualities.find((q) => q.url === (selectedQualityUrl || streamUrl))?.label || 'Auto';

    useEffect(() => {
      undoneUuidsRef.current.clear();
      setLastSkipped(null);
      setStreamFailed(false);
      setSelectedQualityUrl(null);
      setShowQualityMenu(false);
      setCurrentTime(initialStartSec);
      setDuration(video.durationSec || 0);
    }, [video.videoId, video.durationSec, initialStartSec]);

    useEffect(() => {
      setUseDirectStream(Boolean(adFreeStreamPreferred && activeDirectSrc && !streamFailed));
    }, [adFreeStreamPreferred, activeDirectSrc, streamFailed]);

    const performSeek = useCallback(
      (sec: number) => {
        const clamped = Math.max(0, duration > 0 ? Math.min(duration, sec) : sec);
        setCurrentTime(clamped);
        if (useDirectStream && htmlVideoRef.current) {
          htmlVideoRef.current.currentTime = clamped;
        } else if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.seekTo(clamped, true);
        }
      },
      [useDirectStream, duration]
    );

    const togglePlay = useCallback(() => {
      if (useDirectStream && htmlVideoRef.current) {
        if (htmlVideoRef.current.paused) {
          void htmlVideoRef.current.play();
          setIsPlaying(true);
        } else {
          htmlVideoRef.current.pause();
          setIsPlaying(false);
        }
      } else if (ytPlayerRef.current && ytReadyRef.current) {
        const state = ytPlayerRef.current.getPlayerState();
        if (state === 1) {
          ytPlayerRef.current.pauseVideo();
          setIsPlaying(false);
        } else {
          ytPlayerRef.current.playVideo();
          setIsPlaying(true);
        }
      }
    }, [useDirectStream]);

    const applyVolume = useCallback(
      (nextVol: number) => {
        const clamped = Math.max(0, Math.min(100, nextVol));
        setVolume(clamped);
        setIsMuted(clamped === 0);
        if (useDirectStream && htmlVideoRef.current) {
          htmlVideoRef.current.volume = clamped / 100;
          htmlVideoRef.current.muted = clamped === 0;
        } else if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.setVolume(clamped);
          if (clamped === 0) ytPlayerRef.current.mute();
          else ytPlayerRef.current.unMute();
        }
      },
      [useDirectStream]
    );

    const toggleMute = useCallback(() => {
      if (isMuted || volume === 0) {
        applyVolume(volume === 0 ? 80 : volume);
        if (useDirectStream && htmlVideoRef.current) htmlVideoRef.current.muted = false;
        if (ytPlayerRef.current && ytReadyRef.current) ytPlayerRef.current.unMute();
        setIsMuted(false);
      } else {
        if (useDirectStream && htmlVideoRef.current) htmlVideoRef.current.muted = true;
        if (ytPlayerRef.current && ytReadyRef.current) ytPlayerRef.current.mute();
        setIsMuted(true);
      }
    }, [isMuted, volume, applyVolume, useDirectStream]);

    const toggleSubtitles = useCallback(() => {
      setCcEnabled((prev) => {
        const next = !prev;
        if (!useDirectStream && ytPlayerRef.current && ytReadyRef.current) {
          try {
            if (next) {
              ytPlayerRef.current.loadModule?.('captions');
              ytPlayerRef.current.setOption?.('captions', 'track', { languageCode: 'id' });
            } else {
              ytPlayerRef.current.unloadModule?.('captions');
            }
          } catch {
            // ignore unsupported YT caption command
          }
        }
        return next;
      });
    }, [useDirectStream]);

    const handleFullscreen = () => {
      const el = stageContainerRef.current;
      if (!el) return;
      if (document.fullscreenElement) {
        void document.exitFullscreen?.();
      } else {
        void el.requestFullscreen?.();
      }
    };

    // Android YouTube Double-Tap Gesture (-10s left / +10s right)
    const handleGestureTap = (side: 'left' | 'right') => {
      const now = Date.now();
      if (lastTapRef.current.side === side && now - lastTapRef.current.at < 320) {
        const delta = side === 'left' ? -10 : 10;
        performSeek(currentTime + delta);
        setGestureFeedback({ side, text: side === 'left' ? '-10d' : '+10d' });
        if (gestureTimerRef.current) clearTimeout(gestureTimerRef.current);
        gestureTimerRef.current = setTimeout(() => setGestureFeedback(null), 650);
        lastTapRef.current = { side, at: 0 };
      } else {
        lastTapRef.current = { side, at: now };
      }
    };

    useImperativeHandle(
      ref,
      () => ({
        seekTo: performSeek,
        togglePlay,
        getCurrentTime: () => currentTime,
      }),
      [performSeek, togglePlay, currentTime]
    );

    // Mount / Update YouTube No-Cookie IFrame Player when not using direct stream
    useEffect(() => {
      if (useDirectStream) {
        if (ytPlayerRef.current) {
          try {
            ytPlayerRef.current.destroy();
          } catch {
            // ignore
          }
          ytPlayerRef.current = null;
          ytReadyRef.current = false;
        }
        return;
      }

      let cancelled = false;

      void loadYouTubeIframeAPI().then(() => {
        if (cancelled || !ytHostRef.current || !window.YT?.Player) return;

        if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.loadVideoById({
            videoId: video.videoId,
            startSeconds: initialStartSec > 5 ? initialStartSec : 0,
          });
          return;
        }

        ytHostRef.current.innerHTML = '';
        const mountDiv = document.createElement('div');
        mountDiv.className = 'w-full h-full';
        ytHostRef.current.appendChild(mountDiv);

        ytPlayerRef.current = new window.YT.Player(mountDiv, {
          host: 'https://www.youtube-nocookie.com',
          videoId: video.videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 1,
            rel: 0,
            modestbranding: 1,
            iv_load_policy: 3,
            cc_load_policy: ccEnabled ? 1 : 0,
            hl: 'id',
            playsinline: 1,
            enablejsapi: 1,
            origin: window.location.origin,
            start: initialStartSec > 5 ? Math.floor(initialStartSec) : 0,
          },
          events: {
            onReady: (e: { target: YTPlayerInstance }) => {
              ytReadyRef.current = true;
              e.target.setPlaybackRate(playbackRate);
              e.target.setVolume(volume);
              const d = e.target.getDuration();
              if (d > 0) setDuration(d);
              e.target.playVideo();
            },
            onStateChange: (e: { data: number; target: YTPlayerInstance }) => {
              if (e.data === 1) {
                setIsPlaying(true);
                const d = e.target.getDuration();
                if (d > 0) setDuration(d);
              } else if (e.data === 2) {
                setIsPlaying(false);
              } else if (e.data === 0) {
                if (loopVideo) {
                  e.target.seekTo(0, true);
                  e.target.playVideo();
                } else {
                  setIsPlaying(false);
                  if (autoplayNext) onVideoEnded();
                }
              }
            },
          },
        });
      });

      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [useDirectStream, video.videoId]);

    useEffect(() => {
      return () => {
        if (ytPlayerRef.current) {
          try {
            ytPlayerRef.current.destroy();
          } catch {
            // ignore
          }
          ytPlayerRef.current = null;
        }
      };
    }, []);

    useEffect(() => {
      if (useDirectStream && htmlVideoRef.current) {
        htmlVideoRef.current.playbackRate = playbackRate;
      } else if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.setPlaybackRate(playbackRate);
        } catch {
          // ignore
        }
      }
    }, [playbackRate, useDirectStream]);

    // Real-time 200ms engine for SponsorBlock auto-skip, A-B loop, and timeline sync
    useEffect(() => {
      const interval = setInterval(() => {
        let t = 0;
        let d = duration;

        if (useDirectStream && htmlVideoRef.current) {
          t = htmlVideoRef.current.currentTime || 0;
          if (htmlVideoRef.current.duration && Number.isFinite(htmlVideoRef.current.duration)) {
            d = htmlVideoRef.current.duration;
          }
        } else if (ytPlayerRef.current && ytReadyRef.current) {
          try {
            t = ytPlayerRef.current.getCurrentTime() || 0;
            const ytd = ytPlayerRef.current.getDuration();
            if (ytd > 0) d = ytd;
          } catch {
            return;
          }
        } else {
          return;
        }

        setCurrentTime(t);
        if (d > 0 && Math.abs(d - duration) > 0.5) {
          setDuration(d);
        }

        const now = Date.now();
        if (now - lastSyncReportRef.current > 4000 && t > 2) {
          lastSyncReportRef.current = now;
          onTimeSync(t, d);
        }

        if (abLoop.b !== null && t >= abLoop.b) {
          performSeek(abLoop.a ?? 0);
          return;
        }

        if (sponsorBlockEnabled && segments.length > 0) {
          for (const seg of segments) {
            if (undoneUuidsRef.current.has(seg.uuid)) continue;
            if (t >= seg.start && t < seg.end - 0.35) {
              performSeek(seg.end);
              setLastSkipped(seg);
              const savedSec = Math.max(1, Math.round(seg.end - seg.start));
              onSponsorSkipped(seg, savedSec);
              if (skipToastTimerRef.current) clearTimeout(skipToastTimerRef.current);
              skipToastTimerRef.current = setTimeout(() => setLastSkipped(null), 5500);
              break;
            }
          }
        }
      }, 200);

      return () => clearInterval(interval);
    }, [
      useDirectStream,
      duration,
      abLoop.a,
      abLoop.b,
      sponsorBlockEnabled,
      segments,
      performSeek,
      onTimeSync,
      onSponsorSkipped,
    ]);

    const handleUndoSkip = () => {
      if (!lastSkipped) return;
      undoneUuidsRef.current.add(lastSkipped.uuid);
      performSeek(lastSkipped.start);
      setLastSkipped(null);
    };

    const handleScrubClick = (e: React.MouseEvent<HTMLDivElement>) => {
      if (!duration || duration <= 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      performSeek(ratio * duration);
    };

    const handleSelectQuality = (url: string) => {
      pendingResumeSecRef.current = currentTime;
      setSelectedQualityUrl(url);
      setShowQualityMenu(false);
    };

    const effectiveDuration = duration > 0 ? duration : video.durationSec || 1;
    const progressPct = Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100));

    return (
      <div
        className={
          isMini
            ? 'fixed bottom-[76px] lg:bottom-5 right-3 sm:right-5 z-40 w-[300px] sm:w-[348px] rounded-2xl bg-[#121215] border border-[#26262C] shadow-2xl shadow-black/80 overflow-hidden transition-transform duration-200'
            : 'relative w-full'
        }
      >
        {!isMini && ambilightEnabled && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-4 -z-10 rounded-3xl opacity-30 blur-3xl transition-opacity duration-500"
            style={{
              backgroundImage: `url(${video.thumbnail})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }}
          />
        )}

        {/* Main 16:9 Stage Frame */}
        <div
          ref={stageContainerRef}
          className={`relative w-full aspect-video bg-black overflow-hidden ${
            isMini ? '' : 'rounded-xl sm:rounded-2xl border border-[#26262C]/80'
          }`}
        >
          {/* Underlying Media Engine with Brightness Filter */}
          <div
            className={audioMode ? 'opacity-0 pointer-events-none absolute inset-0 w-1 h-1' : 'w-full h-full'}
            style={{ filter: brightness !== 100 ? `brightness(${brightness}%)` : undefined }}
          >
            {useDirectStream && activeDirectSrc ? (
              <video
                ref={htmlVideoRef}
                src={activeDirectSrc}
                poster={video.thumbnail}
                autoPlay
                playsInline
                controls={!isMini}
                loop={loopVideo}
                crossOrigin="anonymous"
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget;
                  if (vid.duration && Number.isFinite(vid.duration)) setDuration(vid.duration);
                  const resumeAt = pendingResumeSecRef.current ?? (initialStartSec > 5 ? initialStartSec : 0);
                  if (resumeAt > 0) {
                    vid.currentTime = resumeAt;
                    pendingResumeSecRef.current = null;
                  }
                  vid.playbackRate = playbackRate;
                  vid.volume = volume / 100;
                }}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => {
                  if (!loopVideo && autoplayNext) onVideoEnded();
                }}
                onError={() => {
                  setStreamFailed(true);
                  setUseDirectStream(false);
                }}
                className="w-full h-full object-contain bg-black"
              >
                {ccEnabled &&
                  subtitles.slice(0, 3).map((sub, i) => (
                    <track
                      key={sub.code + i}
                      kind="subtitles"
                      srcLang={sub.code}
                      label={sub.name}
                      src={sub.url}
                      default={i === 0}
                    />
                  ))}
              </video>
            ) : (
              <div ref={ytHostRef} className="w-full h-full" />
            )}
          </div>

          {/* Android YouTube Double-Tap Gesture Zones (Edge strips so native controls remain clickable) */}
          {!isMini && !audioMode && (
            <>
              <div
                onClick={() => handleGestureTap('left')}
                aria-hidden="true"
                className="absolute left-0 top-0 bottom-14 w-[24%] z-10 cursor-pointer"
              />
              <div
                onClick={() => handleGestureTap('right')}
                aria-hidden="true"
                className="absolute right-0 top-0 bottom-14 w-[24%] z-10 cursor-pointer"
              />
            </>
          )}

          {/* Double-Tap Seek Visual Indicator */}
          {gestureFeedback && (
            <div
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-20 px-4 py-2.5 rounded-2xl bg-black/80 border border-white/15 text-white font-mono-num text-sm font-semibold flex items-center gap-1.5 ${
                gestureFeedback.side === 'left' ? 'left-6' : 'right-6'
              }`}
            >
              {gestureFeedback.side === 'left' ? (
                <RotateCcw className="w-4 h-4 text-[var(--primary)]" />
              ) : (
                <FastForward className="w-4 h-4 text-[var(--primary)]" />
              )}
              <span>{gestureFeedback.text}</span>
            </div>
          )}

          {/* Rich Visual Audio / Focus Mode Studio Stage */}
          {audioMode && (
            <div className="absolute inset-0 flex flex-col justify-between overflow-hidden">
              <img
                src={VISUAL_ASSETS.audioStage}
                alt="Studio Audio Stage"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-55 scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/55 to-[#09090B]/35" />

              <div className="relative z-10 flex items-center justify-between px-4 pt-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F4F4F5]/90">
                  <Headphones className="w-3.5 h-3.5 text-[var(--primary)]" />
                  Mode Audio
                </span>
                {!isMini && (
                  <button
                    type="button"
                    onClick={onToggleAudioMode}
                    className="px-2.5 py-1 text-xs font-medium bg-black/60 hover:bg-black/80 text-[#F4F4F5] rounded-lg border border-white/10 transition-colors"
                  >
                    Tampilkan Video
                  </button>
                )}
              </div>

              <div className="relative z-10 flex items-center justify-center gap-5 px-5 my-auto">
                <div
                  className={`relative ${
                    isMini ? 'w-14 h-14' : 'w-28 h-28 sm:w-36 sm:h-36'
                  } rounded-full overflow-hidden border-2 border-[#26262C] shadow-2xl vinyl-spin ${
                    isPlaying ? '' : 'vinyl-paused'
                  }`}
                >
                  <img
                    src={video.thumbnail}
                    alt={video.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 m-auto w-5 h-5 rounded-full bg-[#09090B] border-2 border-[var(--primary)]" />
                </div>

                {!isMini && (
                  <div className="max-w-sm space-y-2.5">
                    <h3 className="font-display text-base sm:text-lg font-semibold text-white line-clamp-2">
                      {video.title}
                    </h3>
                    <p className="text-xs text-[#A1A1AA]">{video.channelName}</p>
                    <div className="flex items-end gap-1 h-5 pt-1" aria-hidden="true">
                      {[0, 0.2, 0.4, 0.15, 0.35, 0.55, 0.25].map((delay, idx) => (
                        <span
                          key={idx}
                          className={`w-1 rounded-full bg-[var(--primary)] ${isPlaying ? 'eq-bar' : 'h-1.5'}`}
                          style={{
                            height: '100%',
                            animationDelay: `${delay}s`,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="relative z-10 flex items-center justify-center gap-3 pb-3">
                <button
                  type="button"
                  onClick={() => performSeek(Math.max(0, currentTime - 10))}
                  className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                  aria-label="Mundur 10 detik"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  className="w-11 h-11 rounded-full bg-[var(--primary)] text-white flex items-center justify-center transition-opacity hover:opacity-90"
                  aria-label={isPlaying ? 'Jeda' : 'Putar'}
                >
                  {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => performSeek(currentTime + 10)}
                  className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                  aria-label="Maju 10 detik"
                >
                  <FastForward className="w-4 h-4" />
                </button>
                {hasNextVideo && (
                  <button
                    type="button"
                    onClick={onNextVideo}
                    className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                    aria-label="Video berikutnya"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Live SponsorBlock Auto-Skip Overlay Toast with Instant Undo */}
          {lastSkipped && (
            <div className="absolute bottom-3 left-3 right-3 sm:right-auto z-20 flex items-center gap-3 px-3.5 py-2 rounded-xl bg-[#09090B]/92 border border-[#16A34A]/60 backdrop-blur-md text-xs text-[#F4F4F5] shadow-lg">
              <SkipForward className="w-4 h-4 text-[#16A34A] shrink-0" />
              <span className="truncate">
                {SPONSOR_CATEGORY_META[lastSkipped.category]?.label || 'Sponsor'} dilewati ·{' '}
                <span className="font-mono-num">
                  {formatTime(lastSkipped.end - lastSkipped.start)}
                </span>
              </span>
              <button
                type="button"
                onClick={handleUndoSkip}
                className="ml-auto px-2 py-1 text-[11px] font-medium bg-white/10 hover:bg-white/20 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Batalkan
              </button>
            </div>
          )}

          {/* Mini-Player Top Overlay Controls */}
          {isMini && (
            <div className="absolute top-2 right-2 z-20 flex items-center gap-1.5">
              <button
                type="button"
                onClick={onExpandFromMini}
                aria-label="Perbesar pemutar"
                className="w-8 h-8 rounded-lg bg-black/80 hover:bg-black text-white flex items-center justify-center transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onCloseMini}
                aria-label="Tutup mini-player"
                className="w-8 h-8 rounded-lg bg-black/80 hover:bg-[var(--primary)] text-white flex items-center justify-center transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Mini-Player Footer Info & Controls */}
        {isMini ? (
          <div className="px-3 py-2.5 flex items-center gap-2.5 bg-[#121215]">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Jeda' : 'Putar'}
              className="w-9 h-9 rounded-full bg-[var(--primary)] text-white flex items-center justify-center shrink-0 transition-opacity hover:opacity-90"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <div onClick={onExpandFromMini} className="min-w-0 flex-1 cursor-pointer">
              <p className="text-xs font-medium text-[#F4F4F5] truncate">{video.title}</p>
              <p className="text-[11px] text-[#A1A1AA] truncate font-mono-num">
                {video.channelName} · {formatTime(currentTime)}
              </p>
            </div>
            {hasNextVideo && (
              <button
                type="button"
                onClick={onNextVideo}
                aria-label="Video berikutnya"
                className="w-8 h-8 rounded-lg hover:bg-[#18181C] text-[#A1A1AA] hover:text-white flex items-center justify-center shrink-0"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : (
          /* SponsorBlock, A-B Timeline, Volume, Brightness, Quality, CC, Next & Fullscreen Bar */
          <div className="mt-2.5 px-1 space-y-2">
            <div
              role="slider"
              aria-label="Garis waktu video & segmen SponsorBlock"
              aria-valuemin={0}
              aria-valuemax={Math.floor(effectiveDuration)}
              aria-valuenow={Math.floor(currentTime)}
              tabIndex={0}
              onClick={handleScrubClick}
              className="group relative h-2.5 w-full rounded-full bg-[#1C1C22] cursor-pointer overflow-hidden"
            >
              <div
                className="absolute inset-y-0 left-0 bg-[var(--primary)] transition-[width] duration-150"
                style={{ width: `${progressPct}%` }}
              />

              {abLoop.a !== null && abLoop.b !== null && abLoop.b > abLoop.a && (
                <div
                  className="absolute inset-y-0 bg-[#D97706]/70 border-x border-[#F59E0B]"
                  style={{
                    left: `${(abLoop.a / effectiveDuration) * 100}%`,
                    width: `${((abLoop.b - abLoop.a) / effectiveDuration) * 100}%`,
                  }}
                />
              )}

              {sponsorBlockEnabled &&
                segments.map((seg) => {
                  const left = Math.min(100, (seg.start / effectiveDuration) * 100);
                  const width = Math.max(
                    0.8,
                    Math.min(100 - left, ((seg.end - seg.start) / effectiveDuration) * 100)
                  );
                  const meta = SPONSOR_CATEGORY_META[seg.category] || SPONSOR_CATEGORY_META.sponsor;
                  return (
                    <div
                      key={seg.uuid}
                      title={`${meta.label}: ${formatTime(seg.start)}–${formatTime(seg.end)}`}
                      className={`absolute inset-y-0 ${meta.bgClass} opacity-90 hover:opacity-100`}
                      style={{ left: `${left}%`, width: `${width}%` }}
                    />
                  );
                })}
            </div>

            {/* Compact Transport, Next/Autoplay, Quality, CC, Volume/Brightness & Fullscreen */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#A1A1AA]">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="inline-flex items-center gap-1.5 text-[#F4F4F5] hover:text-white transition-colors"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span className="font-mono-num">
                    {formatTime(currentTime)} / {formatTime(duration || video.durationSec)}
                  </span>
                </button>

                {hasNextVideo && (
                  <button
                    type="button"
                    onClick={onNextVideo}
                    title="Video berikutnya"
                    className="p-1.5 rounded-lg hover:bg-[#18181C] text-[#F4F4F5] transition-colors"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                )}

                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="hidden sm:inline-flex items-center gap-1 text-[#16A34A]">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap">
                    {useDirectStream ? 'Stream Bebas Iklan' : 'Pemutar Bersih'}
                  </span>
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {/* Autoplay Toggle */}
                <button
                  type="button"
                  onClick={onToggleAutoplay}
                  title="Putar otomatis berikutnya"
                  className={`h-8 px-2 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                    autoplayNext
                      ? 'bg-[#18181C] text-[#F4F4F5] border border-[#3F3F46]'
                      : 'text-[#71717A] hover:text-[#F4F4F5]'
                  }`}
                >
                  Autoplay {autoplayNext ? 'ON' : 'OFF'}
                </button>

                {/* CC / Subtitles Toggle */}
                <button
                  type="button"
                  onClick={toggleSubtitles}
                  title="Subtitle / CC"
                  className={`h-8 px-2 rounded-lg inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${
                    ccEnabled
                      ? 'bg-[var(--primary)]/20 text-white border border-[var(--primary)]/50'
                      : 'hover:bg-[#18181C] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <Subtitles className="w-3.5 h-3.5" />
                  <span>CC</span>
                </button>

                {/* Quality Selector */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowQualityMenu((v) => !v)}
                    title="Kualitas Video"
                    className="h-8 px-2 rounded-lg hover:bg-[#18181C] text-[#A1A1AA] hover:text-white inline-flex items-center gap-1 text-[11px] font-mono-num transition-colors"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>{activeQualityLabel}</span>
                  </button>
                  {showQualityMenu && (
                    <div className="absolute right-0 bottom-9 w-32 rounded-xl bg-[#121215] border border-[#26262C] shadow-2xl p-1.5 z-30 space-y-0.5">
                      {qualities.length > 0 ? (
                        qualities.map((q) => (
                          <button
                            key={q.height}
                            type="button"
                            onClick={() => handleSelectQuality(q.url)}
                            className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-mono-num transition-colors ${
                              (selectedQualityUrl || streamUrl) === q.url
                                ? 'bg-[var(--primary)] text-white'
                                : 'text-[#F4F4F5] hover:bg-[#18181C]'
                            }`}
                          >
                            {q.label}
                          </button>
                        ))
                      ) : (
                        <div className="px-2.5 py-1.5 text-[11px] text-[#A1A1AA]">
                          Auto (HD)
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Volume & Brightness Quick Panel Toggle */}
                <button
                  type="button"
                  onClick={() => setShowDisplaySliders((v) => !v)}
                  title="Volume & Kecerahan"
                  className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors ${
                    showDisplaySliders
                      ? 'bg-[#18181C] text-white'
                      : 'hover:bg-[#18181C] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                </button>

                {/* Theater Mode */}
                <button
                  type="button"
                  onClick={onToggleTheater}
                  title="Mode Teater (T)"
                  className="hidden lg:inline-flex h-8 px-2 rounded-lg hover:bg-[#18181C] text-[#A1A1AA] hover:text-white items-center gap-1 text-[11px]"
                >
                  {theaterMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>

                {/* Native Fullscreen */}
                <button
                  type="button"
                  onClick={handleFullscreen}
                  title="Layar Penuh"
                  className="h-8 w-8 rounded-lg hover:bg-[#18181C] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors"
                >
                  <Maximize className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Compact Volume & Brightness Sliders */}
            {showDisplaySliders && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-3 py-2.5 rounded-xl bg-[#121215] border border-[#26262C]">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={toggleMute}
                    className="text-[#F4F4F5] hover:text-white"
                    aria-label="Bisukan"
                  >
                    {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => applyVolume(Number(e.target.value))}
                    className="flex-1 accent-[var(--primary)] h-1.5 cursor-pointer"
                  />
                  <span className="w-9 text-right font-mono-num text-[11px] text-[#A1A1AA]">
                    {isMuted ? 0 : volume}%
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Sun className="w-4 h-4 text-[#F4F4F5] shrink-0" />
                  <input
                    type="range"
                    min={45}
                    max={135}
                    value={brightness}
                    onChange={(e) => setBrightness(Number(e.target.value))}
                    className="flex-1 accent-[var(--primary)] h-1.5 cursor-pointer"
                  />
                  <span className="w-9 text-right font-mono-num text-[11px] text-[#A1A1AA]">
                    {brightness}%
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
);

UnifiedPlayer.displayName = 'UnifiedPlayer';
