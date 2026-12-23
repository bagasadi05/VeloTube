import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import yts from 'yt-search';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const CHANNEL_ID_RE = /^UC[a-zA-Z0-9_-]{22}$/;
const PLAYLIST_ID_RE = /^[a-zA-Z0-9_-]{10,64}$/;
const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
]);

const PIPED_INSTANCES = [
  'https://pipedapi.kavin.rocks',
  'https://api.piped.private.coffee',
  'https://pipedapi.adminforge.de',
];

const ALLOWED_SPONSOR_CATEGORIES = new Set([
  'sponsor',
  'selfpromo',
  'interaction',
  'intro',
  'outro',
  'preview',
  'filler',
  'music_offtopic',
]);

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  if (cache.size > 400) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export interface NormalizedVideo {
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

function formatViews(views: number): string {
  if (!Number.isFinite(views) || views <= 0) return '';
  if (views >= 1_000_000_000) return `${(views / 1_000_000_000).toFixed(1)}M`;
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1)} jt`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(1)} rb`;
  return String(views);
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function extractChannelIdFromUrl(url: string | undefined): string {
  if (!url) return '';
  const match = url.match(/\/channel\/(UC[a-zA-Z0-9_-]{22})/);
  return match ? match[1] : '';
}

function normalizeYtsVideo(v: Record<string, unknown>): NormalizedVideo | null {
  const videoId = String(v.videoId || '');
  if (!VIDEO_ID_RE.test(videoId)) return null;
  const durationObj = v.duration as { seconds?: number; timestamp?: string } | undefined;
  const durationSec =
    typeof v.seconds === 'number'
      ? v.seconds
      : typeof durationObj?.seconds === 'number'
      ? durationObj.seconds
      : 0;
  const durationLabel =
    String(v.timestamp || durationObj?.timestamp || formatDuration(durationSec));
  const author = (v.author as { name?: string; url?: string } | undefined) || {};
  const urlStr = String(v.url || '');
  const title = String(v.title || 'Untitled Video');
  const isShort =
    urlStr.includes('/shorts/') ||
    (durationSec > 0 && durationSec <= 61) ||
    /#shorts\b/i.test(title);
  const views = typeof v.views === 'number' ? v.views : 0;

  return {
    videoId,
    title,
    channelName: String(author.name || 'YouTube'),
    channelId: extractChannelIdFromUrl(author.url),
    channelUrl: String(author.url || ''),
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    durationSec,
    durationLabel,
    views,
    viewsLabel: views > 0 ? `${formatViews(views)} ditonton` : '',
    publishedLabel: String(v.ago || v.uploadDate || ''),
    description: String(v.description || ''),
    isShort,
  };
}

function parseChaptersFromDescription(description: string): Array<{ timeSec: number; label: string; timestamp: string }> {
  if (!description) return [];
  const chapters: Array<{ timeSec: number; label: string; timestamp: string }> = [];
  const lines = description.split(/\r?\n/);
  const lineRe = /(?:^|\s)(\d{1,2}:)?(\d{1,2}):(\d{2})(?:\s*[-–—|]?\s*)(.+)/;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.length > 140) continue;
    const m = trimmed.match(lineRe);
    if (!m) continue;
    const h = m[1] ? parseInt(m[1].replace(':', ''), 10) : 0;
    const min = parseInt(m[2], 10);
    const sec = parseInt(m[3], 10);
    if (min > 59 || sec > 59) continue;
    const timeSec = h * 3600 + min * 60 + sec;
    const label = m[4].trim().slice(0, 80);
    if (!label) continue;
    chapters.push({
      timeSec,
      label,
      timestamp: formatDuration(timeSec),
    });
    if (chapters.length >= 25) break;
  }
  return chapters;
}

async function fetchWithTimeout(url: string, timeoutMs = 4500, headers: Record<string, string> = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'VeloTube/1.0 (+https://velotube.app)',
        Accept: 'application/json, text/xml, */*',
        ...headers,
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

interface CleanStreamPayload {
  streamUrl: string | null;
  audioUrl: string | null;
  hlsUrl: string | null;
  qualities: Array<{ label: string; height: number; url: string }>;
  subtitles: Array<{ code: string; name: string; url: string }>;
  source: 'piped' | 'nocookie';
  channelAvatar: string | null;
  subscriberCount: string | null;
  fullDescription: string | null;
  relatedStreams: NormalizedVideo[];
}

async function resolveCleanStream(videoId: string): Promise<CleanStreamPayload> {
  const cacheKey = `cleanstream:${videoId}`;
  const cached = getCached<CleanStreamPayload>(cacheKey);
  if (cached) return cached;

  for (const base of PIPED_INSTANCES) {
    try {
      const res = await fetchWithTimeout(`${base}/streams/${videoId}`, 2600);
      if (!res.ok) continue;
      const data = (await res.json()) as Record<string, unknown>;
      const videoStreams = Array.isArray(data.videoStreams) ? (data.videoStreams as Array<Record<string, unknown>>) : [];
      const audioStreams = Array.isArray(data.audioStreams) ? (data.audioStreams as Array<Record<string, unknown>>) : [];
      const rawSubtitles = Array.isArray(data.subtitles) ? (data.subtitles as Array<Record<string, unknown>>) : [];

      const progressive = videoStreams
        .filter((s) => s.videoOnly === false && typeof s.url === 'string' && String(s.mimeType || '').includes('mp4'))
        .sort((a, b) => (Number(b.height) || 0) - (Number(a.height) || 0));

      const seenHeights = new Set<number>();
      const qualities: Array<{ label: string; height: number; url: string }> = [];
      for (const s of progressive) {
        const height = Number(s.height) || 0;
        const url = String(s.url || '');
        if (!url.startsWith('https://') || height <= 0 || seenHeights.has(height)) continue;
        seenHeights.add(height);
        qualities.push({
          label: String(s.quality || `${height}p`),
          height,
          url,
        });
      }

      const subtitles: Array<{ code: string; name: string; url: string }> = [];
      for (const sub of rawSubtitles) {
        const url = String(sub.url || '');
        if (!url.startsWith('https://')) continue;
        subtitles.push({
          code: String(sub.code || 'id').slice(0, 12),
          name: String(sub.name || sub.code || 'Subtitle').slice(0, 40),
          url,
        });
        if (subtitles.length >= 8) break;
      }

      const bestAudio = audioStreams
        .filter((s) => typeof s.url === 'string' && String(s.mimeType || '').includes('mp4'))
        .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));

      const hlsUrl = typeof data.hls === 'string' && data.hls.startsWith('https://') ? data.hls : null;
      const streamUrl = qualities[0]?.url || null;
      const audioUrl =
        bestAudio[0] && typeof bestAudio[0].url === 'string' && bestAudio[0].url.startsWith('https://')
          ? bestAudio[0].url
          : null;

      const rawRelated = Array.isArray(data.relatedStreams) ? (data.relatedStreams as Array<Record<string, unknown>>) : [];
      const relatedStreams: NormalizedVideo[] = [];
      for (const item of rawRelated) {
        const u = String(item.url || '');
        const match = u.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
        if (!match) continue;
        const vid = match[1];
        const dur = typeof item.duration === 'number' ? item.duration : 0;
        const views = typeof item.views === 'number' ? item.views : 0;
        const isShort = Boolean(item.isShort) || (dur > 0 && dur <= 61);
        relatedStreams.push({
          videoId: vid,
          title: String(item.title || ''),
          channelName: String(item.uploaderName || 'YouTube'),
          channelId: extractChannelIdFromUrl(String(item.uploaderUrl || '')),
          channelUrl: item.uploaderUrl ? `https://www.youtube.com${String(item.uploaderUrl)}` : '',
          thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          durationSec: dur,
          durationLabel: formatDuration(dur),
          views,
          viewsLabel: views > 0 ? `${formatViews(views)} ditonton` : '',
          publishedLabel: String(item.uploadedDate || ''),
          description: '',
          isShort,
        });
      }

      const subCountNum = typeof data.uploaderSubscriberCount === 'number' ? data.uploaderSubscriberCount : 0;
      const result: CleanStreamPayload = {
        streamUrl,
        audioUrl,
        hlsUrl,
        qualities,
        subtitles,
        source: streamUrl ? 'piped' : 'nocookie',
        channelAvatar: typeof data.uploaderAvatar === 'string' ? data.uploaderAvatar : null,
        subscriberCount: subCountNum > 0 ? `${formatViews(subCountNum)} subscriber` : null,
        fullDescription: typeof data.description === 'string' ? data.description.replace(/<[^>]+>/g, ' ').trim() : null,
        relatedStreams: relatedStreams.slice(0, 16),
      };
      setCached(cacheKey, result, 1000 * 60 * 5);
      return result;
    } catch {
      // Move seamlessly to next mirror or fallback
    }
  }

  const fallback: CleanStreamPayload = {
    streamUrl: null,
    audioUrl: null,
    hlsUrl: null,
    qualities: [],
    subtitles: [],
    source: 'nocookie',
    channelAvatar: null,
    subscriberCount: null,
    fullDescription: null,
    relatedStreams: [],
  };
  setCached(cacheKey, fallback, 1000 * 60 * 2);
  return fallback;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseYouTubeAtomFeed(xml: string, channelId: string): NormalizedVideo[] {
  const entries = xml.split('<entry>').slice(1);
  const channelTitleMatch = xml.match(/<title>([^<]+)<\/title>/);
  const fallbackChannelName = channelTitleMatch ? decodeXmlEntities(channelTitleMatch[1]) : 'Channel';
  const videos: NormalizedVideo[] = [];

  for (const entry of entries) {
    const idMatch = entry.match(/<yt:videoId>([a-zA-Z0-9_-]{11})<\/yt:videoId>/);
    if (!idMatch) continue;
    const videoId = idMatch[1];
    const titleMatch = entry.match(/<title>([^<]+)<\/title>/);
    const authorMatch = entry.match(/<name>([^<]+)<\/name>/);
    const publishedMatch = entry.match(/<published>([^<]+)<\/published>/);
    const viewsMatch = entry.match(/views="(\d+)"/);
    const descMatch = entry.match(/<media:description>([\s\S]*?)<\/media:description>/);
    const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : 'Video';
    const views = viewsMatch ? parseInt(viewsMatch[1], 10) : 0;
    const publishedIso = publishedMatch ? publishedMatch[1] : '';
    let publishedLabel = '';
    if (publishedIso) {
      const diffHours = Math.max(1, Math.floor((Date.now() - Date.parse(publishedIso)) / 3_600_000));
      if (diffHours < 24) publishedLabel = `${diffHours} jam lalu`;
      else if (diffHours < 24 * 30) publishedLabel = `${Math.floor(diffHours / 24)} hari lalu`;
      else publishedLabel = `${Math.floor(diffHours / (24 * 30))} bulan lalu`;
    }

    videos.push({
      videoId,
      title,
      channelName: authorMatch ? decodeXmlEntities(authorMatch[1]) : fallbackChannelName,
      channelId,
      channelUrl: `https://www.youtube.com/channel/${channelId}`,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      durationSec: 0,
      durationLabel: '',
      views,
      viewsLabel: views > 0 ? `${formatViews(views)} ditonton` : '',
      publishedLabel,
      description: descMatch ? decodeXmlEntities(descMatch[1]).slice(0, 600) : '',
      isShort: /#shorts\b/i.test(title),
    });
  }
  return videos;
}

async function resolveChannelIdFromHandleOrUrl(ytUrl: URL): Promise<{ channelId: string; channelName: string } | null> {
  const pathMatch = ytUrl.pathname.match(/\/channel\/(UC[a-zA-Z0-9_-]{22})/);
  if (pathMatch) {
    return { channelId: pathMatch[1], channelName: '' };
  }
  // Safely fetch only allowlisted youtube.com channel URL to extract canonical channelId
  try {
    const res = await fetchWithTimeout(ytUrl.toString(), 4500, {
      'Accept-Language': 'en-US,en;q=0.9',
    });
    if (!res.ok) return null;
    const html = await res.text();
    const idMatch =
      html.match(/"externalId":"(UC[a-zA-Z0-9_-]{22})"/) ||
      html.match(/channel_id=(UC[a-zA-Z0-9_-]{22})/) ||
      html.match(/"channelId":"(UC[a-zA-Z0-9_-]{22})"/);
    if (!idMatch) return null;
    const nameMatch = html.match(/<meta property="og:title" content="([^"]+)"/);
    return {
      channelId: idMatch[1],
      channelName: nameMatch ? decodeXmlEntities(nameMatch[1]) : '',
    };
  } catch {
    return null;
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // 1. Direct YouTube Search
  app.get('/api/youtube/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().slice(0, 160);
      const hideShorts = req.query.hideShorts === 'true';
      if (!q) {
        return res.json({ videos: [] });
      }

      const cacheKey = `search:${q.toLowerCase()}:${hideShorts}`;
      const cached = getCached<{ videos: NormalizedVideo[] }>(cacheKey);
      if (cached) return res.json(cached);

      const result = await yts(q);
      const rawVideos = Array.isArray(result.videos) ? result.videos : [];
      let videos: NormalizedVideo[] = rawVideos
        .map((v: unknown) => normalizeYtsVideo(v as Record<string, unknown>))
        .filter((v: NormalizedVideo | null): v is NormalizedVideo => v !== null);

      if (hideShorts) {
        videos = videos.filter((v: NormalizedVideo) => !v.isShort);
      }

      const payload = { videos: videos.slice(0, 24) };
      setCached(cacheKey, payload, 1000 * 60 * 3);
      return res.json(payload);
    } catch (error) {
      console.error('Search proxy error:', error);
      return res.status(502).json({ error: 'Gagal memuat hasil pencarian YouTube.', videos: [] });
    }
  });

  // 2. Video Detail + Related + Chapters + Clean Stream Resolver
  app.get('/api/youtube/video/:id', async (req, res) => {
    try {
      const videoId = String(req.params.id || '').trim();
      const hideShorts = req.query.hideShorts === 'true';
      if (!VIDEO_ID_RE.test(videoId)) {
        return res.status(400).json({ error: 'ID video YouTube tidak valid.' });
      }

      const cacheKey = `video:${videoId}:${hideShorts}`;
      const cached = getCached<Record<string, unknown>>(cacheKey);
      if (cached) return res.json(cached);

      const [ytsMeta, streamInfo] = await Promise.all([
        yts({ videoId }).catch(() => null),
        resolveCleanStream(videoId),
      ]);

      let video: NormalizedVideo;
      if (ytsMeta) {
        video = normalizeYtsVideo(ytsMeta as unknown as Record<string, unknown>) || {
          videoId,
          title: String(ytsMeta.title || 'YouTube Video'),
          channelName: String(ytsMeta.author?.name || 'YouTube'),
          channelId: extractChannelIdFromUrl(ytsMeta.author?.url),
          channelUrl: String(ytsMeta.author?.url || ''),
          thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          durationSec: Number(ytsMeta.seconds || 0),
          durationLabel: String(ytsMeta.timestamp || formatDuration(Number(ytsMeta.seconds || 0))),
          views: Number(ytsMeta.views || 0),
          viewsLabel: ytsMeta.views ? `${formatViews(Number(ytsMeta.views))} ditonton` : '',
          publishedLabel: String(ytsMeta.ago || ytsMeta.uploadDate || ''),
          description: String(ytsMeta.description || ''),
          isShort: false,
        };
      } else {
        // Fallback oEmbed
        const oembedRes = await fetchWithTimeout(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
          3500
        ).catch(() => null);
        const oembed = oembedRes && oembedRes.ok ? ((await oembedRes.json()) as Record<string, unknown>) : {};
        video = {
          videoId,
          title: String(oembed.title || `Video ${videoId}`),
          channelName: String(oembed.author_name || 'YouTube'),
          channelId: '',
          channelUrl: String(oembed.author_url || ''),
          thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          durationSec: 0,
          durationLabel: '',
          views: 0,
          viewsLabel: '',
          publishedLabel: '',
          description: streamInfo.fullDescription || '',
          isShort: false,
        };
      }

      if (streamInfo.fullDescription && streamInfo.fullDescription.length > video.description.length) {
        video.description = streamInfo.fullDescription;
      }

      let related = streamInfo.relatedStreams;
      if (related.length < 6) {
        const queryHint = `${video.channelName} ${video.title.split(' ').slice(0, 4).join(' ')}`.trim();
        const searchRel = await yts(queryHint).catch(() => ({ videos: [] }));
        const fallbackRelated = (Array.isArray(searchRel.videos) ? searchRel.videos : [])
          .map((v: unknown) => normalizeYtsVideo(v as Record<string, unknown>))
          .filter((v: NormalizedVideo | null): v is NormalizedVideo => v !== null && v.videoId !== videoId);
        related = [...related, ...fallbackRelated];
      }

      // Deduplicate and optionally filter shorts
      const seen = new Set<string>([videoId]);
      const dedupRelated: NormalizedVideo[] = [];
      for (const item of related) {
        if (seen.has(item.videoId)) continue;
        if (hideShorts && item.isShort) continue;
        seen.add(item.videoId);
        dedupRelated.push(item);
        if (dedupRelated.length >= 14) break;
      }

      const chapters = parseChaptersFromDescription(video.description);

      const payload = {
        video,
        chapters,
        related: dedupRelated,
        playback: {
          streamUrl: streamInfo.streamUrl,
          audioUrl: streamInfo.audioUrl,
          hlsUrl: streamInfo.hlsUrl,
          qualities: streamInfo.qualities,
          subtitles: streamInfo.subtitles,
          source: streamInfo.source,
        },
        channelMeta: {
          avatar: streamInfo.channelAvatar,
          subscriberCount: streamInfo.subscriberCount,
        },
      };

      setCached(cacheKey, payload, 1000 * 60 * 4);
      return res.json(payload);
    } catch (error) {
      console.error('Video detail error:', error);
      return res.status(502).json({ error: 'Gagal memuat detail video.' });
    }
  });

  // 3. Smart URL Resolver (Video, Playlist, Channel) with strict host allowlist
  app.get('/api/youtube/resolve', async (req, res) => {
    try {
      const raw = String(req.query.url || '').trim().slice(0, 512);
      if (!raw) {
        return res.status(400).json({ error: 'Tautan tidak boleh kosong.' });
      }

      // Accept raw 11-char video ID directly
      if (VIDEO_ID_RE.test(raw)) {
        return res.json({ type: 'video', videoId: raw });
      }

      let parsed: URL;
      try {
        parsed = new URL(raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`);
      } catch {
        return res.status(400).json({ error: 'Format tautan tidak valid.' });
      }

      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return res.status(400).json({ error: 'Protokol tautan tidak didukung.' });
      }

      const host = parsed.hostname.toLowerCase();
      if (!ALLOWED_YT_HOSTS.has(host)) {
        return res.status(400).json({ error: 'Hanya tautan resmi YouTube (youtube.com / youtu.be) yang diizinkan.' });
      }

      // Check youtu.be/<id>
      if (host === 'youtu.be' || host === 'www.youtu.be') {
        const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
        if (VIDEO_ID_RE.test(id)) {
          return res.json({ type: 'video', videoId: id });
        }
      }

      // Check /watch?v=... or /shorts/... or /embed/... or /live/...
      const vParam = parsed.searchParams.get('v');
      const listParam = parsed.searchParams.get('list');
      const pathVidMatch = parsed.pathname.match(/^\/(shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);

      if (listParam && PLAYLIST_ID_RE.test(listParam) && (!vParam || parsed.pathname.startsWith('/playlist'))) {
        const listRes = await yts({ listId: listParam }).catch(() => null);
        if (listRes && Array.isArray(listRes.videos)) {
          const videos = listRes.videos
            .map((v: unknown) => normalizeYtsVideo(v as Record<string, unknown>))
            .filter((v: NormalizedVideo | null): v is NormalizedVideo => v !== null);
          return res.json({
            type: 'playlist',
            playlistId: listParam,
            title: String(listRes.title || 'Playlist YouTube'),
            author: String(listRes.author?.name || 'YouTube'),
            videos,
          });
        }
      }

      if (vParam && VIDEO_ID_RE.test(vParam)) {
        return res.json({ type: 'video', videoId: vParam, playlistId: listParam && PLAYLIST_ID_RE.test(listParam) ? listParam : undefined });
      }

      if (pathVidMatch && VIDEO_ID_RE.test(pathVidMatch[2])) {
        return res.json({ type: 'video', videoId: pathVidMatch[2] });
      }

      // Check Channel URL (/@handle, /channel/UC..., /c/..., /user/...)
      if (/^\/(@|channel\/|c\/|user\/)/.test(parsed.pathname)) {
        const resolved = await resolveChannelIdFromHandleOrUrl(parsed);
        if (resolved && CHANNEL_ID_RE.test(resolved.channelId)) {
          const feedRes = await fetchWithTimeout(
            `https://www.youtube.com/feeds/videos.xml?channel_id=${resolved.channelId}`,
            4500
          ).catch(() => null);
          const xml = feedRes && feedRes.ok ? await feedRes.text() : '';
          const videos = xml ? parseYouTubeAtomFeed(xml, resolved.channelId) : [];
          return res.json({
            type: 'channel',
            channel: {
              channelId: resolved.channelId,
              name: resolved.channelName || videos[0]?.channelName || 'Channel YouTube',
              url: `https://www.youtube.com/channel/${resolved.channelId}`,
              thumbnail: videos[0]?.thumbnail || '',
            },
            videos,
          });
        }
      }

      return res.status(400).json({ error: 'Tidak dapat mengenali video, playlist, atau channel dari tautan tersebut.' });
    } catch (error) {
      console.error('Resolve URL error:', error);
      return res.status(502).json({ error: 'Gagal memproses tautan YouTube.' });
    }
  });

  // 4. Subscriptions RSS Feed Proxy
  app.get('/api/youtube/feed', async (req, res) => {
    try {
      const rawIds = String(req.query.channelIds || '')
        .split(',')
        .map((id) => id.trim())
        .filter((id) => CHANNEL_ID_RE.test(id))
        .slice(0, 15);
      const hideShorts = req.query.hideShorts === 'true';

      if (rawIds.length === 0) {
        return res.json({ videos: [] });
      }

      const cacheKey = `feed:${rawIds.sort().join(',')}:${hideShorts}`;
      const cached = getCached<{ videos: NormalizedVideo[] }>(cacheKey);
      if (cached) return res.json(cached);

      const results = await Promise.all(
        rawIds.map(async (channelId) => {
          try {
            const response = await fetchWithTimeout(
              `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`,
              4000
            );
            if (!response.ok) return [];
            const xml = await response.text();
            return parseYouTubeAtomFeed(xml, channelId);
          } catch {
            return [];
          }
        })
      );

      let merged = results.flat();
      if (hideShorts) {
        merged = merged.filter((v) => !v.isShort);
      }

      const payload = { videos: merged.slice(0, 36) };
      setCached(cacheKey, payload, 1000 * 60 * 3);
      return res.json(payload);
    } catch (error) {
      console.error('RSS feed error:', error);
      return res.status(502).json({ error: 'Gagal memuat feed langganan.', videos: [] });
    }
  });

  // 5. Real SponsorBlock Public API (Privacy-Preserving SHA-256 K-Anonymity Prefix)
  app.get('/api/youtube/sponsorblock', async (req, res) => {
    try {
      const videoId = String(req.query.videoId || '').trim();
      if (!VIDEO_ID_RE.test(videoId)) {
        return res.status(400).json({ error: 'ID video tidak valid.', segments: [] });
      }

      const requestedCats = String(req.query.categories || 'sponsor,selfpromo,interaction,intro,outro,filler,music_offtopic')
        .split(',')
        .map((c) => c.trim())
        .filter((c) => ALLOWED_SPONSOR_CATEGORIES.has(c));

      const categories = requestedCats.length > 0 ? requestedCats : ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro'];
      const cacheKey = `sb:${videoId}:${categories.sort().join(',')}`;
      const cached = getCached<{ segments: unknown[] }>(cacheKey);
      if (cached) return res.json(cached);

      const sha256Prefix = crypto.createHash('sha256').update(videoId).digest('hex').slice(0, 4);
      const qs = new URLSearchParams({
        categories: JSON.stringify(categories),
        actionTypes: JSON.stringify(['skip']),
      });

      const response = await fetchWithTimeout(
        `https://sponsor.ajay.app/api/skipSegments/${sha256Prefix}?${qs.toString()}`,
        4500
      );

      if (response.status === 404) {
        const empty = { segments: [] };
        setCached(cacheKey, empty, 1000 * 60 * 10);
        return res.json(empty);
      }

      if (!response.ok) {
        return res.json({ segments: [] });
      }

      const list = (await response.json()) as Array<{ videoID: string; segments: Array<Record<string, unknown>> }>;
      const match = Array.isArray(list) ? list.find((item) => item.videoID === videoId) : null;
      const segments = (match?.segments || [])
        .filter((seg) => Array.isArray(seg.segment) && seg.segment.length === 2)
        .map((seg) => ({
          uuid: String(seg.UUID || ''),
          category: String(seg.category || 'sponsor'),
          start: Number((seg.segment as number[])[0]),
          end: Number((seg.segment as number[])[1]),
          votes: Number(seg.votes || 0),
        }))
        .sort((a, b) => a.start - b.start);

      const payload = { segments };
      setCached(cacheKey, payload, 1000 * 60 * 15);
      return res.json(payload);
    } catch {
      return res.json({ segments: [] });
    }
  });

  // 6. Real Return YouTube Dislike Public API Proxy
  app.get('/api/youtube/dislikes', async (req, res) => {
    try {
      const videoId = String(req.query.videoId || '').trim();
      if (!VIDEO_ID_RE.test(videoId)) {
        return res.status(400).json({ error: 'ID video tidak valid.' });
      }

      const cacheKey = `ryd:${videoId}`;
      const cached = getCached<Record<string, unknown>>(cacheKey);
      if (cached) return res.json(cached);

      const response = await fetchWithTimeout(
        `https://returnyoutubedislikeapi.com/votes?videoId=${encodeURIComponent(videoId)}`,
        4000
      );

      if (!response.ok) {
        return res.json({ available: false, likes: 0, dislikes: 0, rating: 0, viewCount: 0 });
      }

      const data = (await response.json()) as Record<string, unknown>;
      const payload = {
        available: true,
        likes: Number(data.likes || 0),
        dislikes: Number(data.dislikes || 0),
        rating: Number(data.rating || 0),
        viewCount: Number(data.viewCount || 0),
      };
      setCached(cacheKey, payload, 1000 * 60 * 10);
      return res.json(payload);
    } catch {
      return res.json({ available: false, likes: 0, dislikes: 0, rating: 0, viewCount: 0 });
    }
  });

  // 7. Live YouTube Search Autocomplete Suggestions
  app.get('/api/youtube/suggest', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().slice(0, 100);
      if (q.length < 2) return res.json({ suggestions: [] });

      const cacheKey = `suggest:${q.toLowerCase()}`;
      const cached = getCached<{ suggestions: string[] }>(cacheKey);
      if (cached) return res.json(cached);

      const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=id&gl=ID&q=${encodeURIComponent(q)}`;
      const response = await fetchWithTimeout(url, 3000, {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      });
      if (!response.ok) return res.json({ suggestions: [] });

      const data = (await response.json()) as unknown;
      const rawList = Array.isArray(data) && Array.isArray(data[1]) ? (data[1] as unknown[]) : [];
      const suggestions = rawList
        .map((item) => (typeof item === 'string' ? item : Array.isArray(item) ? String(item[0] || '') : ''))
        .filter((s) => s.length > 0)
        .slice(0, 8);

      const payload = { suggestions };
      setCached(cacheKey, payload, 1000 * 60 * 5);
      return res.json(payload);
    } catch {
      return res.json({ suggestions: [] });
    }
  });

  // 8. YouTube Home Feed (Trending Indonesia + Category Tabs + Blended Profile Feed)
  app.get('/api/youtube/home', async (req, res) => {
    try {
      const category = String(req.query.category || 'all').trim().toLowerCase();
      const topic = String(req.query.topic || 'trending indonesia').trim().slice(0, 100);
      const hideShorts = req.query.hideShorts === 'true';
      const channelIds = String(req.query.channelIds || '')
        .split(',')
        .map((id) => id.trim())
        .filter((id) => CHANNEL_ID_RE.test(id))
        .slice(0, 6);

      const cacheKey = `home:${category}:${topic.toLowerCase()}:${channelIds.sort().join(',')}:${hideShorts}`;
      const cached = getCached<{ videos: NormalizedVideo[] }>(cacheKey);
      if (cached) return res.json(cached);

      const categoryQueries: Record<string, string> = {
        trending: 'trending indonesia terbaru hari ini',
        music: 'musik terbaru indonesia official music video hits',
        gaming: 'gaming indonesia gameplay terbaru 4k',
        live: 'live streaming youtube indonesia',
        podcast: 'podcast indonesia full episode terbaru',
        tech: 'review gadget teknologi indonesia terbaru',
        news: 'berita indonesia hari ini terbaru live',
      };

      const fetchPipedTrendingID = async (): Promise<NormalizedVideo[]> => {
        for (const base of PIPED_INSTANCES) {
          try {
            const r = await fetchWithTimeout(`${base}/trending?region=ID`, 2400);
            if (!r.ok) continue;
            const arr = (await r.json()) as Array<Record<string, unknown>>;
            if (!Array.isArray(arr) || arr.length === 0) continue;
            const mapped: NormalizedVideo[] = [];
            for (const item of arr) {
              const u = String(item.url || '');
              const match = u.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
              if (!match) continue;
              const vid = match[1];
              const dur = typeof item.duration === 'number' ? item.duration : 0;
              const views = typeof item.views === 'number' ? item.views : 0;
              const isShort = Boolean(item.isShort) || (dur > 0 && dur <= 61);
              mapped.push({
                videoId: vid,
                title: String(item.title || 'Video'),
                channelName: String(item.uploaderName || 'YouTube'),
                channelId: extractChannelIdFromUrl(String(item.uploaderUrl || '')),
                channelUrl: item.uploaderUrl ? `https://www.youtube.com${String(item.uploaderUrl)}` : '',
                thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                durationSec: dur,
                durationLabel: formatDuration(dur),
                views,
                viewsLabel: views > 0 ? `${formatViews(views)} ditonton` : '',
                publishedLabel: String(item.uploadedDate || ''),
                description: '',
                isShort,
              });
            }
            if (mapped.length > 0) return mapped;
          } catch {
            // Try next instance
          }
        }
        return [];
      };

      const searchQueryVideos = async (qStr: string): Promise<NormalizedVideo[]> => {
        try {
          const result = await yts(qStr);
          const rawVideos = Array.isArray(result.videos) ? result.videos : [];
          return rawVideos
            .map((v: unknown) => normalizeYtsVideo(v as Record<string, unknown>))
            .filter((v: NormalizedVideo | null): v is NormalizedVideo => v !== null);
        } catch {
          return [];
        }
      };

      let combined: NormalizedVideo[] = [];

      if (category === 'all') {
        const [trendingRes, topicRes, subsFeeds] = await Promise.all([
          fetchPipedTrendingID().then((items) =>
            items.length > 0 ? items : searchQueryVideos(categoryQueries.trending)
          ),
          searchQueryVideos(topic),
          Promise.all(
            channelIds.map(async (cid) => {
              try {
                const r = await fetchWithTimeout(`https://www.youtube.com/feeds/videos.xml?channel_id=${cid}`, 3000);
                if (!r.ok) return [];
                return parseYouTubeAtomFeed(await r.text(), cid).slice(0, 3);
              } catch {
                return [];
              }
            })
          ),
        ]);

        const subVideos = subsFeeds.flat();
        // Interleave Subscriptions + Profile Topic + Trending Indonesia for a rich YouTube-like Home feed
        const maxLen = Math.max(trendingRes.length, topicRes.length, subVideos.length);
        for (let i = 0; i < maxLen; i++) {
          if (subVideos[i]) combined.push(subVideos[i]);
          if (topicRes[i]) combined.push(topicRes[i]);
          if (trendingRes[i]) combined.push(trendingRes[i]);
        }
      } else if (category === 'trending') {
        const pipedTrending = await fetchPipedTrendingID();
        combined = pipedTrending.length > 0 ? pipedTrending : await searchQueryVideos(categoryQueries.trending);
      } else {
        const qStr = categoryQueries[category] || topic;
        combined = await searchQueryVideos(qStr);
      }

      const seen = new Set<string>();
      const deduped: NormalizedVideo[] = [];
      for (const v of combined) {
        if (seen.has(v.videoId)) continue;
        if (hideShorts && v.isShort) continue;
        seen.add(v.videoId);
        deduped.push(v);
        if (deduped.length >= 28) break;
      }

      const payload = { videos: deduped };
      setCached(cacheKey, payload, 1000 * 60 * 3);
      return res.json(payload);
    } catch (error) {
      console.error('Home feed error:', error);
      return res.status(502).json({ error: 'Gagal memuat beranda.', videos: [] });
    }
  });

  // 9. Live Public YouTube Comments Proxy (Safe plain-text stripped)
  app.get('/api/youtube/comments/:id', async (req, res) => {
    try {
      const videoId = String(req.params.id || '').trim();
      if (!VIDEO_ID_RE.test(videoId)) {
        return res.status(400).json({ comments: [], available: false });
      }

      const cacheKey = `comments:${videoId}`;
      const cached = getCached<{ comments: unknown[]; available: boolean }>(cacheKey);
      if (cached) return res.json(cached);

      for (const base of PIPED_INSTANCES) {
        try {
          const r = await fetchWithTimeout(`${base}/comments/${videoId}`, 3200);
          if (!r.ok) continue;
          const data = (await r.json()) as { comments?: Array<Record<string, unknown>> };
          const raw = Array.isArray(data.comments) ? data.comments : [];
          const comments = raw.slice(0, 30).map((c, idx) => ({
            id: String(c.commentId || `c-${idx}`),
            author: String(c.author || 'YouTube User').slice(0, 80),
            avatar: typeof c.thumbnail === 'string' && c.thumbnail.startsWith('https://') ? c.thumbnail : '',
            text: decodeXmlEntities(String(c.commentText || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).trim().slice(0, 800),
            likes: Number(c.likeCount || 0),
            published: String(c.commentedTime || ''),
            verified: Boolean(c.verified),
            pinned: Boolean(c.pinned),
          })).filter((c) => c.text.length > 0);

          const payload = { comments, available: true };
          setCached(cacheKey, payload, 1000 * 60 * 5);
          return res.json(payload);
        } catch {
          // Try next mirror
        }
      }

      const empty = { comments: [], available: false };
      setCached(cacheKey, empty, 1000 * 60 * 2);
      return res.json(empty);
    } catch {
      return res.json({ comments: [], available: false });
    }
  });

  // Mount Vite dev server in development or serve built dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VeloTube server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start VeloTube server:', err);
  process.exit(1);
});
