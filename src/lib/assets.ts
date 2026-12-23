import type { AvatarKey } from '../types';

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
