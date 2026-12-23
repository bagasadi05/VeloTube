export type AvatarKey = 'personal' | 'work' | 'music' | 'gaming';

export type AccentKey = 'crimson' | 'amber' | 'sky' | 'emerald' | 'violet';

export type HomeCategory =
  | 'all'
  | 'trending'
  | 'music'
  | 'gaming'
  | 'live'
  | 'podcast'
  | 'tech'
  | 'news';

export type SponsorCategory =
  | 'sponsor'
  | 'selfpromo'
  | 'interaction'
  | 'intro'
  | 'outro'
  | 'preview'
  | 'filler'
  | 'music_offtopic';

export interface ProfileExtensions {
  adFreeStreamPreferred: boolean;
  sponsorBlockEnabled: boolean;
  sponsorCategories: SponsorCategory[];
  hideShorts: boolean;
  hideComments: boolean;
  hideRelated: boolean;
  showDislikes: boolean;
  defaultSpeed: number;
  audioMode: boolean;
  ambilightEnabled: boolean;
  focusTimerMinutes: number;
}

export interface YouTubeProfile extends ProfileExtensions {
  id: string;
  name: string;
  avatarKey: AvatarKey;
  accentColor: AccentKey;
  shortcutIndex: number;
  homeTopic: string;
  sponsorSkippedSec: number;
  sponsorSkippedCount: number;
}

export interface VideoItem {
  videoId: string;
  title: string;
  channelName: string;
  channelId: string;
  channelUrl: string;
  thumbnail: string;
  durationSec: number;
  durationLabel: string;
  views: number;
  viewsLabel: string;
  publishedLabel: string;
  description: string;
  isShort: boolean;
}

export interface VideoChapter {
  timeSec: number;
  label: string;
  timestamp: string;
}

export interface VideoQualityOption {
  label: string;
  height: number;
  url: string;
}

export interface SubtitleTrack {
  code: string;
  name: string;
  url: string;
}

export interface YouTubeComment {
  id: string;
  author: string;
  avatar: string;
  text: string;
  likes: number;
  published: string;
  verified: boolean;
  pinned: boolean;
}

export interface SponsorSegment {
  uuid: string;
  category: SponsorCategory;
  start: number;
  end: number;
  votes: number;
}

export interface DislikeStats {
  available: boolean;
  likes: number;
  dislikes: number;
  rating: number;
  viewCount: number;
}

export interface ChannelSubscription {
  channelId: string;
  name: string;
  url: string;
  thumbnail: string;
  subscribedAtMs?: number;
}

export interface CompactPlaylistVideo {
  videoId: string;
  title: string;
  channelName: string;
  channelId: string;
  thumbnail: string;
  durationSec: number;
  durationLabel: string;
}

export interface ProfilePlaylist {
  id: string;
  name: string;
  isWatchLater: boolean;
  items: CompactPlaylistVideo[];
}

export interface TimestampNote {
  id: string;
  timeSec: number;
  text: string;
}

export interface WatchHistoryEntry {
  videoId: string;
  title: string;
  channelName: string;
  channelId: string;
  thumbnail: string;
  durationSec: number;
  lastPositionSec: number;
  notes: TimestampNote[];
  updatedAtMs: number;
}

export type AppView = 'home' | 'watch' | 'subscriptions' | 'playlists' | 'history' | 'extensions';
