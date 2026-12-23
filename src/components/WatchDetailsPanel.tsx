import React, { useState } from 'react';
import {
  BadgeCheck,
  Bell,
  Bookmark,
  Check,
  Clock,
  Headphones,
  ListPlus,
  MessageSquare,
  PictureInPicture2,
  Pin,
  Plus,
  Repeat,
  Share2,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { formatCompactCount, formatTime, SPONSOR_CATEGORY_META } from '../lib/youtubeApi';
import type {
  ChannelSubscription,
  DislikeStats,
  ProfilePlaylist,
  SponsorSegment,
  TimestampNote,
  VideoChapter,
  VideoItem,
  YouTubeComment,
  YouTubeProfile,
} from '../types';

interface WatchDetailsPanelProps {
  video: VideoItem;
  chapters: VideoChapter[];
  channelMeta: { avatar: string | null; subscriberCount: string | null };
  dislikes: DislikeStats;
  segments: SponsorSegment[];
  comments: YouTubeComment[];
  commentsLoading: boolean;
  totalSavedSec: number;
  profile: YouTubeProfile;
  isSubscribed: boolean;
  playlists: ProfilePlaylist[];
  notes: TimestampNote[];
  playbackRate: number;
  loopVideo: boolean;
  abLoop: { a: number | null; b: number | null };
  focusRemainingSec: number | null;
  onToggleSubscribe: (channel: ChannelSubscription) => void;
  onSaveToPlaylist: (playlistId: string, video: VideoItem) => void;
  onCreatePlaylist: (name: string) => void;
  onChangeSpeed: (rate: number) => void;
  onToggleLoop: () => void;
  onSetLoopA: () => void;
  onSetLoopB: () => void;
  onClearAB: () => void;
  onToggleSponsorBlock: () => void;
  onToggleAudioMode: () => void;
  onToggleAmbilight: () => void;
  onEnterMiniPlayer: () => void;
  onSeekTo: (sec: number) => void;
  onCopyTimestampLink: () => void;
  onAddNote: (text: string) => void;
  onRemoveNote: (noteId: string) => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export const WatchDetailsPanel: React.FC<WatchDetailsPanelProps> = ({
  video,
  chapters,
  channelMeta,
  dislikes,
  segments,
  comments,
  commentsLoading,
  totalSavedSec,
  profile,
  isSubscribed,
  playlists,
  notes,
  playbackRate,
  loopVideo,
  abLoop,
  focusRemainingSec,
  onToggleSubscribe,
  onSaveToPlaylist,
  onCreatePlaylist,
  onChangeSpeed,
  onToggleLoop,
  onSetLoopA,
  onSetLoopB,
  onClearAB,
  onToggleSponsorBlock,
  onToggleAudioMode,
  onToggleAmbilight,
  onEnterMiniPlayer,
  onSeekTo,
  onCopyTimestampLink,
  onAddNote,
  onRemoveNote,
}) => {
  const [descExpanded, setDescExpanded] = useState(false);
  const [showSaveMenu, setShowSaveMenu] = useState(false);
  const [newPlName, setNewPlName] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [bottomTab, setBottomTab] = useState<'comments' | 'notes'>('comments');

  const likeRatio =
    dislikes.available && dislikes.likes + dislikes.dislikes > 0
      ? Math.round((dislikes.likes / (dislikes.likes + dislikes.dislikes)) * 100)
      : null;

  const isInAnyPlaylist = playlists.some((pl) => pl.items.some((i) => i.videoId === video.videoId));

  return (
    <div className="mt-3.5 space-y-3.5">
      {/* 1. Authentic YouTube Video Title */}
      <h1 className="font-display text-[18px] sm:text-[20px] font-bold leading-snug text-[#F4F4F5]">
        {video.title}
      </h1>

      {/* 2. Authentic YouTube Channel & Primary Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full overflow-hidden bg-[#18181C] border border-[#26262C] shrink-0 flex items-center justify-center text-sm font-semibold text-[#F4F4F5]">
            {channelMeta.avatar ? (
              <img
                src={channelMeta.avatar}
                alt={video.channelName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              video.channelName.slice(0, 1).toUpperCase()
            )}
          </div>

          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-[#F4F4F5] truncate">{video.channelName}</p>
            {channelMeta.subscriberCount && (
              <p className="text-[12px] text-[#A1A1AA] tabular-nums truncate">
                {channelMeta.subscriberCount}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              onToggleSubscribe({
                channelId: video.channelId || `ch-${video.channelName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
                name: video.channelName,
                url: video.channelUrl || `https://www.youtube.com/watch?v=${video.videoId}`,
                thumbnail: channelMeta.avatar || video.thumbnail,
              })
            }
            className={`ml-1 min-h-[40px] px-4 py-2 rounded-full text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              isSubscribed
                ? 'bg-[#18181C] border border-[#26262C] text-[#F4F4F5] hover:bg-[#222228]'
                : 'bg-[#F4F4F5] text-[#09090B] hover:bg-white'
            }`}
          >
            {isSubscribed && <Bell className="w-3.5 h-3.5 text-[var(--primary)]" />}
            <span>{isSubscribed ? 'Langganan' : 'Subscribe'}</span>
          </button>
        </div>

        {/* Right: YouTube-Style Action Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 max-w-full">
          <div className="flex flex-col shrink-0">
            <div className="flex items-center h-10 rounded-full bg-[#18181C] border border-[#26262C] overflow-hidden text-[13px] font-mono-num">
              <div className="flex items-center gap-1.5 px-3.5 text-[#F4F4F5]">
                <ThumbsUp className="w-4 h-4" />
                <span>{dislikes.available ? formatCompactCount(dislikes.likes) : '—'}</span>
              </div>
              {profile.showDislikes && (
                <>
                  <div className="w-px h-5 bg-[#26262C]" />
                  <div className="flex items-center gap-1.5 px-3.5 text-[#A1A1AA]">
                    <ThumbsDown className="w-4 h-4" />
                    <span>{dislikes.available ? formatCompactCount(dislikes.dislikes) : '—'}</span>
                  </div>
                </>
              )}
            </div>
            {profile.showDislikes && likeRatio !== null && (
              <div className="mt-1 h-0.5 w-full rounded-full bg-[#26262C] overflow-hidden" title={`Rasio Suka ${likeRatio}%`}>
                <div className="h-full bg-[#F4F4F5]" style={{ width: `${likeRatio}%` }} />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onCopyTimestampLink}
            className="h-10 px-3.5 rounded-full bg-[#18181C] hover:bg-[#222228] border border-[#26262C] text-[13px] font-medium text-[#F4F4F5] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Share2 className="w-4 h-4" />
            <span>Bagikan</span>
          </button>

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowSaveMenu((v) => !v)}
              className={`h-10 px-3.5 rounded-full border text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isInAnyPlaylist
                  ? 'bg-[var(--primary)]/15 border-[var(--primary)]/50 text-[#F4F4F5]'
                  : 'bg-[#18181C] hover:bg-[#222228] border-[#26262C] text-[#F4F4F5]'
              }`}
            >
              {isInAnyPlaylist ? <Check className="w-4 h-4 text-[var(--primary)]" /> : <ListPlus className="w-4 h-4" />}
              <span>Simpan</span>
            </button>

            {showSaveMenu && (
              <div className="absolute right-0 mt-2 w-60 rounded-xl bg-[#121215] border border-[#26262C] shadow-2xl p-3 z-30 space-y-2">
                <p className="text-xs font-medium text-[#A1A1AA]">Simpan ke ({profile.name})</p>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {playlists.map((pl) => {
                    const checked = pl.items.some((i) => i.videoId === video.videoId);
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => onSaveToPlaylist(pl.id, video)}
                        className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs text-[#F4F4F5] hover:bg-[#18181C] transition-colors"
                      >
                        <span className="truncate">{pl.name}</span>
                        {checked ? (
                          <Check className="w-4 h-4 text-[var(--primary)] shrink-0" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newPlName.trim()) return;
                    onCreatePlaylist(newPlName);
                    setNewPlName('');
                  }}
                  className="pt-2 border-t border-[#26262C] flex gap-1.5"
                >
                  <input
                    type="text"
                    value={newPlName}
                    onChange={(e) => setNewPlName(e.target.value)}
                    placeholder="Playlist baru..."
                    maxLength={60}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#09090B] border border-[#26262C] rounded-lg text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-[var(--primary)]"
                  />
                  <button
                    type="submit"
                    aria-label="Buat playlist"
                    className="w-8 h-8 rounded-lg bg-[var(--primary)] text-white flex items-center justify-center shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleAudioMode}
            className={`h-10 px-3.5 rounded-full border text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              profile.audioMode
                ? 'bg-[var(--primary)] border-[var(--primary)] text-white'
                : 'bg-[#18181C] hover:bg-[#222228] border-[#26262C] text-[#F4F4F5]'
            }`}
          >
            <Headphones className="w-4 h-4" />
            <span>Audio</span>
          </button>

          <button
            type="button"
            onClick={onEnterMiniPlayer}
            className="h-10 px-3.5 rounded-full bg-[#18181C] hover:bg-[#222228] border border-[#26262C] text-[13px] font-medium text-[#F4F4F5] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <PictureInPicture2 className="w-4 h-4" />
            <span>Mini</span>
          </button>
        </div>
      </div>

      {/* 3. Pro Control Strip */}
      <div className="flex flex-wrap items-center gap-2 py-2.5 px-3 rounded-xl bg-[#121215] border border-[#26262C]">
        <button
          type="button"
          onClick={onToggleSponsorBlock}
          className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
            profile.sponsorBlockEnabled
              ? 'bg-[#16A34A]/15 text-[#4ADE80] border border-[#16A34A]/40'
              : 'bg-[#18181C] text-[#A1A1AA] border border-[#26262C]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>SponsorBlock</span>
          {profile.sponsorBlockEnabled && (
            <span className="font-mono-num text-[11px] opacity-90">
              {segments.length > 0 ? `(${segments.length})` : ''}
              {totalSavedSec > 0 ? ` · -${totalSavedSec}d` : ''}
            </span>
          )}
        </button>

        <div className="flex items-center bg-[#09090B] rounded-lg p-0.5 border border-[#26262C]">
          {SPEED_OPTIONS.map((rate) => (
            <button
              key={rate}
              type="button"
              onClick={() => onChangeSpeed(rate)}
              className={`px-2 py-1 text-[11px] font-mono-num rounded-md transition-colors whitespace-nowrap ${
                playbackRate === rate
                  ? 'bg-[var(--primary)] text-white font-semibold'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              {rate}x
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onToggleLoop}
          className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
            loopVideo
              ? 'bg-[var(--primary)]/15 text-white border border-[var(--primary)]/50'
              : 'bg-[#18181C] text-[#A1A1AA] hover:text-[#F4F4F5] border border-[#26262C]'
          }`}
        >
          <Repeat className="w-3.5 h-3.5" />
          <span>Loop</span>
        </button>

        <div className="flex items-center gap-1 bg-[#09090B] rounded-lg p-0.5 border border-[#26262C] text-[11px] font-mono-num">
          <button
            type="button"
            onClick={onSetLoopA}
            className={`px-2 py-1 rounded-md transition-colors ${
              abLoop.a !== null ? 'bg-[#D97706]/25 text-[#FBBF24]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            {abLoop.a !== null ? `A ${formatTime(abLoop.a)}` : 'Set A'}
          </button>
          <button
            type="button"
            onClick={onSetLoopB}
            className={`px-2 py-1 rounded-md transition-colors ${
              abLoop.b !== null ? 'bg-[#D97706]/25 text-[#FBBF24]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            {abLoop.b !== null ? `B ${formatTime(abLoop.b)}` : 'Set B'}
          </button>
          {(abLoop.a !== null || abLoop.b !== null) && (
            <button
              type="button"
              onClick={onClearAB}
              className="px-1.5 py-1 text-[#A1A1AA] hover:text-white"
              title="Reset A-B"
            >
              ×
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleAmbilight}
          className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
            profile.ambilightEnabled
              ? 'bg-[#18181C] text-[#F4F4F5] border border-[#3F3F46]'
              : 'bg-transparent text-[#A1A1AA] hover:text-[#F4F4F5] border border-[#26262C]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-[var(--primary)]" />
          <span>Ambilight</span>
        </button>

        {focusRemainingSec !== null && (
          <div className="ml-auto inline-flex items-center gap-1.5 text-xs font-mono-num text-[#FBBF24]">
            <Clock className="w-3.5 h-3.5" />
            <span>Fokus {formatTime(focusRemainingSec)}</span>
          </div>
        )}
      </div>

      {/* SponsorBlock Segment Jump Strip */}
      {profile.sponsorBlockEnabled && segments.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 text-xs">
          {segments.map((seg) => {
            const meta = SPONSOR_CATEGORY_META[seg.category] || SPONSOR_CATEGORY_META.sponsor;
            return (
              <button
                key={seg.uuid}
                type="button"
                onClick={() => onSeekTo(seg.end)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#121215] hover:bg-[#18181C] border border-[#26262C] text-[#F4F4F5] whitespace-nowrap shrink-0 transition-colors"
              >
                <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: meta.color }} />
                <span>{meta.label}</span>
                <span className="font-mono-num text-[#A1A1AA]">
                  {formatTime(seg.start)}–{formatTime(seg.end)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 4. Collapsible YouTube-Style Description & Chapters Box */}
      <div className="rounded-xl bg-[#121215] border border-[#26262C] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-[#F4F4F5]">
          <div className="flex items-center gap-2 tabular-nums">
            {video.viewsLabel && <span>{video.viewsLabel}</span>}
            {video.viewsLabel && video.publishedLabel && <span aria-hidden="true">·</span>}
            {video.publishedLabel && <span className="text-[#A1A1AA]">{video.publishedLabel}</span>}
          </div>
          {video.description && (
            <button
              type="button"
              onClick={() => setDescExpanded((v) => !v)}
              className="text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors"
            >
              {descExpanded ? 'Ringkas' : 'Selengkapnya'}
            </button>
          )}
        </div>

        {chapters.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {chapters.map((ch) => (
              <button
                key={`${ch.timeSec}-${ch.label}`}
                type="button"
                onClick={() => onSeekTo(ch.timeSec)}
                className="px-2.5 py-1.5 rounded-lg bg-[#18181C] hover:bg-[#222228] border border-[#26262C] text-xs text-[#F4F4F5] whitespace-nowrap shrink-0 transition-colors"
              >
                <span className="font-mono-num text-[var(--primary)] mr-1.5">{ch.timestamp}</span>
                <span>{ch.label}</span>
              </button>
            ))}
          </div>
        )}

        {video.description && (
          <p
            className={`text-[13px] leading-relaxed text-[#A1A1AA] whitespace-pre-line ${
              descExpanded ? '' : 'line-clamp-2'
            }`}
          >
            {video.description}
          </p>
        )}
      </div>

      {/* 5. Real YouTube Comments & Per-Profile Timestamp Notes (Hidden if hideComments is active) */}
      {!profile.hideComments && (
        <div className="rounded-xl bg-[#121215] border border-[#26262C] p-3.5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#09090B] border border-[#26262C]">
              <button
                type="button"
                onClick={() => setBottomTab('comments')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
                  bottomTab === 'comments'
                    ? 'bg-[#18181C] text-white'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Komentar</span>
                {comments.length > 0 && (
                  <span className="font-mono-num text-[11px] text-[#A1A1AA]">{comments.length}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setBottomTab('notes')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
                  bottomTab === 'notes'
                    ? 'bg-[#18181C] text-white'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                <span>Catatan ({profile.name})</span>
                <span className="font-mono-num text-[11px] text-[#A1A1AA]">{notes.length}</span>
              </button>
            </div>
          </div>

          {bottomTab === 'comments' ? (
            commentsLoading ? (
              <div className="space-y-3 animate-pulse">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="flex gap-3">
                    <div className="w-8 h-8 rounded-full bg-[#18181C] shrink-0" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3 bg-[#18181C] rounded w-1/3" />
                      <div className="h-3.5 bg-[#18181C] rounded w-5/6" />
                    </div>
                  </div>
                ))}
              </div>
            ) : comments.length === 0 ? (
              <p className="text-xs text-[#A1A1AA] py-2">
                Komentar YouTube belum tersedia untuk video ini atau sedang dibatasi.
              </p>
            ) : (
              <div className="space-y-4 max-h-[420px] overflow-y-auto pr-1">
                {comments.map((c) => (
                  <div key={c.id} className="flex gap-3">
                    <div className="w-8 h-8 rounded-full overflow-hidden bg-[#18181C] border border-[#26262C] shrink-0 flex items-center justify-center text-xs font-semibold text-[#F4F4F5]">
                      {c.avatar ? (
                        <img
                          src={c.avatar}
                          alt={c.author}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        c.author.slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-medium text-[#F4F4F5] truncate">{c.author}</span>
                        {c.verified && <BadgeCheck className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" />}
                        {c.pinned && <Pin className="w-3 h-3 text-[var(--primary)] shrink-0" />}
                        {c.published && (
                          <>
                            <span aria-hidden="true" className="text-[#71717A]">·</span>
                            <span className="text-[11px] text-[#71717A] shrink-0">{c.published}</span>
                          </>
                        )}
                      </div>
                      <p className="text-[13px] leading-relaxed text-[#D4D4D8] whitespace-pre-line break-words">
                        {c.text}
                      </p>
                      {c.likes > 0 && (
                        <div className="inline-flex items-center gap-1 text-[11px] font-mono-num text-[#A1A1AA] pt-0.5">
                          <ThumbsUp className="w-3 h-3" />
                          <span>{formatCompactCount(c.likes)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!noteDraft.trim()) return;
                  onAddNote(noteDraft);
                  setNoteDraft('');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Tandai momen di waktu sekarang..."
                  maxLength={140}
                  className="flex-1 min-w-0 h-10 px-3 text-xs bg-[#09090B] border border-[#26262C] rounded-lg text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-[var(--primary)]"
                />
                <button
                  type="submit"
                  className="h-10 px-3.5 rounded-lg bg-[#18181C] hover:bg-[#222228] border border-[#26262C] text-xs font-medium text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0"
                >
                  Tandai
                </button>
              </form>

              {notes.length > 0 && (
                <div className="space-y-1.5">
                  {notes.map((n) => (
                    <div
                      key={n.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#09090B]/70 border border-[#26262C]/70 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onSeekTo(n.timeSec)}
                        className="flex items-center gap-2 min-w-0 text-left hover:text-white transition-colors"
                      >
                        <span className="font-mono-num text-[var(--primary)] shrink-0">
                          {formatTime(n.timeSec)}
                        </span>
                        <span className="text-[#F4F4F5] truncate">{n.text}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveNote(n.id)}
                        aria-label="Hapus catatan"
                        className="p-1 text-[#71717A] hover:text-[var(--primary)] transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
