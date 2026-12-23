import type {
  DislikeStats,
  HomeCategory,
  SponsorCategory,
  SponsorSegment,
  SubtitleTrack,
  VideoChapter,
  VideoItem,
  VideoQualityOption,
  YouTubeComment,
} from '../types';

export interface VideoDetailResponse {
  video: VideoItem;
  chapters: VideoChapter[];
  related: VideoItem[];
  playback: {
    streamUrl: string | null;
    audioUrl: string | null;
    hlsUrl: string | null;
    qualities: VideoQualityOption[];
    subtitles: SubtitleTrack[];
    source: 'piped' | 'nocookie';
  };
  channelMeta: {
    avatar: string | null;
    subscriberCount: string | null;
  };
}

export type ResolveResult =
  | { type: 'video'; videoId: string; playlistId?: string }
  | { type: 'playlist'; playlistId: string; title: string; author: string; videos: VideoItem[] }
  | {
      type: 'channel';
      channel: { channelId: string; name: string; url: string; thumbnail: string };
      videos: VideoItem[];
    };

export function looksLikeYouTubeUrl(input: string): boolean {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return false;
  return /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(trimmed);
}

export async function fetchSearchSuggestions(query: string): Promise<string[]> {
  const clean = query.trim();
  if (clean.length < 2 || looksLikeYouTubeUrl(clean)) return [];
  const res = await fetch(`/api/youtube/suggest?q=${encodeURIComponent(clean)}`);
  if (!res.ok) return [];
  const data = (await res.json()) as { suggestions?: string[] };
  return data.suggestions || [];
}

export async function fetchHomeFeedByCategory(params: {
  category: HomeCategory;
  topic: string;
  channelIds: string[];
  hideShorts: boolean;
}): Promise<VideoItem[]> {
  const qs = new URLSearchParams({
    category: params.category,
    topic: params.topic,
    hideShorts: String(params.hideShorts),
  });
  if (params.channelIds.length > 0) {
    qs.set('channelIds', params.channelIds.slice(0, 10).join(','));
  }
  const res = await fetch(`/api/youtube/home?${qs.toString()}`);
  if (!res.ok) throw new Error('Gagal memuat beranda YouTube.');
  const data = (await res.json()) as { videos?: VideoItem[] };
  return data.videos || [];
}

export async function searchYouTube(query: string, hideShorts: boolean): Promise<VideoItem[]> {
  const params = new URLSearchParams({
    q: query.trim(),
    hideShorts: String(hideShorts),
  });
  const res = await fetch(`/api/youtube/search?${params.toString()}`);
  if (!res.ok) throw new Error('Gagal mencari video YouTube.');
  const data = (await res.json()) as { videos?: VideoItem[] };
  return data.videos || [];
}

export async function fetchVideoDetail(videoId: string, hideShorts: boolean): Promise<VideoDetailResponse> {
  const params = new URLSearchParams({ hideShorts: String(hideShorts) });
  const res = await fetch(`/api/youtube/video/${encodeURIComponent(videoId)}?${params.toString()}`);
  if (!res.ok) throw new Error('Gagal memuat detail video.');
  return (await res.json()) as VideoDetailResponse;
}

export async function fetchVideoComments(videoId: string): Promise<{
  comments: YouTubeComment[];
  available: boolean;
}> {
  const res = await fetch(`/api/youtube/comments/${encodeURIComponent(videoId)}`);
  if (!res.ok) return { comments: [], available: false };
  return (await res.json()) as { comments: YouTubeComment[]; available: boolean };
}

export async function resolveYouTubeUrl(url: string): Promise<ResolveResult> {
  const params = new URLSearchParams({ url: url.trim() });
  const res = await fetch(`/api/youtube/resolve?${params.toString()}`);
  const data = (await res.json()) as ResolveResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Tautan YouTube tidak valid.');
  }
  return data;
}

export async function fetchSubscriptionsFeed(channelIds: string[], hideShorts: boolean): Promise<VideoItem[]> {
  if (channelIds.length === 0) return [];
  const params = new URLSearchParams({
    channelIds: channelIds.join(','),
    hideShorts: String(hideShorts),
  });
  const res = await fetch(`/api/youtube/feed?${params.toString()}`);
  if (!res.ok) return [];
  const data = (await res.json()) as { videos?: VideoItem[] };
  return data.videos || [];
}

export async function fetchSponsorSegments(
  videoId: string,
  categories: SponsorCategory[]
): Promise<SponsorSegment[]> {
  if (!videoId || categories.length === 0) return [];
  const params = new URLSearchParams({
    videoId,
    categories: categories.join(','),
  });
  const res = await fetch(`/api/youtube/sponsorblock?${params.toString()}`);
  if (!res.ok) return [];
  const data = (await res.json()) as { segments?: SponsorSegment[] };
  return data.segments || [];
}

export async function fetchDislikeStats(videoId: string): Promise<DislikeStats> {
  const res = await fetch(`/api/youtube/dislikes?videoId=${encodeURIComponent(videoId)}`);
  if (!res.ok) {
    return { available: false, likes: 0, dislikes: 0, rating: 0, viewCount: 0 };
  }
  return (await res.json()) as DislikeStats;
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatSavedDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0d';
  const total = Math.floor(sec);
  if (total < 60) return `${total}d`;
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m < 60) return s > 0 ? `${m}m ${s}d` : `${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h}j ${remM}m`;
}

export function formatCompactCount(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return '0';
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1)}M`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)} jt`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)} rb`;
  return String(num);
}

export const SPONSOR_CATEGORY_META: Record<
  SponsorCategory,
  { label: string; color: string; bgClass: string }
> = {
  sponsor: { label: 'Sponsor', color: '#16A34A', bgClass: 'bg-[#16A34A]' },
  selfpromo: { label: 'Promosi', color: '#EAB308', bgClass: 'bg-[#EAB308]' },
  interaction: { label: 'Subscribe', color: '#C026D3', bgClass: 'bg-[#C026D3]' },
  intro: { label: 'Intro', color: '#06B6D4', bgClass: 'bg-[#06B6D4]' },
  outro: { label: 'Outro', color: '#3B82F6', bgClass: 'bg-[#3B82F6]' },
  preview: { label: 'Preview', color: '#0EA5E9', bgClass: 'bg-[#0EA5E9]' },
  filler: { label: 'Filler', color: '#A855F7', bgClass: 'bg-[#A855F7]' },
  music_offtopic: { label: 'Non-Musik', color: '#F97316', bgClass: 'bg-[#F97316]' },
};
