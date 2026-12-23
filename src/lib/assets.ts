import type { AccentKey, AvatarKey, HomeCategory } from '../types';

export const VISUAL_ASSETS = {
  heroBackdrop: '/src/assets/images/cinema_hero_backdrop_1798013857685.jpg',
  audioStage: '/src/assets/images/audio_mode_stage_1798013858734.jpg',
  avatars: {
    personal: '/src/assets/images/avatar_profile_personal_1798013858788.jpg',
    work: '/src/assets/images/avatar_profile_work_1798013861999.jpg',
    music: '/src/assets/images/avatar_profile_music_1798013859164.jpg',
    gaming: '/src/assets/images/avatar_profile_gaming_1798013860309.jpg',
  } as Record<AvatarKey, string>,
};

export const AVATAR_OPTIONS: Array<{ key: AvatarKey; label: string; src: string }> = [
  { key: 'personal', label: 'Pribadi', src: VISUAL_ASSETS.avatars.personal },
  { key: 'work', label: 'Kerja', src: VISUAL_ASSETS.avatars.work },
  { key: 'music', label: 'Musik', src: VISUAL_ASSETS.avatars.music },
  { key: 'gaming', label: 'Gaming', src: VISUAL_ASSETS.avatars.gaming },
];

export const ACCENT_THEMES: Record<AccentKey, { label: string; hex: string; hoverHex: string }> = {
  crimson: { label: 'Crimson', hex: '#E11D48', hoverHex: '#BE123C' },
  amber: { label: 'Amber', hex: '#D97706', hoverHex: '#B45309' },
  sky: { label: 'Biru', hex: '#0284C7', hoverHex: '#0369A1' },
  emerald: { label: 'Emerald', hex: '#059669', hoverHex: '#047857' },
  violet: { label: 'Violet', hex: '#7C3AED', hoverHex: '#6D28D9' },
};

export const ACCENT_OPTIONS: Array<{ key: AccentKey; label: string; hex: string }> = (
  Object.keys(ACCENT_THEMES) as AccentKey[]
).map((key) => ({ key, label: ACCENT_THEMES[key].label, hex: ACCENT_THEMES[key].hex }));

export const HOME_CATEGORIES: Array<{ id: HomeCategory; label: string }> = [
  { id: 'all', label: 'Untuk Anda' },
  { id: 'trending', label: 'Trending ID' },
  { id: 'music', label: 'Musik' },
  { id: 'gaming', label: 'Game' },
  { id: 'live', label: 'Live' },
  { id: 'podcast', label: 'Podcast' },
  { id: 'tech', label: 'Teknologi' },
  { id: 'news', label: 'Berita' },
];
