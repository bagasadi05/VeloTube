import React from 'react';
import {
  Clock,
  EyeOff,
  Flame,
  Gauge,
  Headphones,
  MessageSquareOff,
  PanelRightClose,
  Shield,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
} from 'lucide-react';
import { VISUAL_ASSETS } from '../lib/assets';
import { formatSavedDuration, SPONSOR_CATEGORY_META } from '../lib/youtubeApi';
import type { ProfileExtensions, SponsorCategory, YouTubeProfile } from '../types';

interface ExtensionsDeckProps {
  profile: YouTubeProfile;
  onUpdate: (patch: Partial<ProfileExtensions>) => void;
}

const ALL_CATEGORIES: SponsorCategory[] = [
  'sponsor',
  'selfpromo',
  'interaction',
  'intro',
  'outro',
  'preview',
  'filler',
  'music_offtopic',
];

const FOCUS_PRESETS = [0, 15, 30, 45, 60];
const DEFAULT_SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export const ExtensionsDeck: React.FC<ExtensionsDeckProps> = ({ profile, onUpdate }) => {
  const tiles: Array<{
    key: keyof ProfileExtensions;
    label: string;
    active: boolean;
    icon: React.ReactNode;
    accent?: 'green' | 'primary';
  }> = [
    {
      key: 'adFreeStreamPreferred',
      label: 'Bebas Iklan',
      active: profile.adFreeStreamPreferred,
      icon: <Shield className="w-5 h-5" />,
      accent: 'green',
    },
    {
      key: 'sponsorBlockEnabled',
      label: 'SponsorBlock',
      active: profile.sponsorBlockEnabled,
      icon: <ShieldCheck className="w-5 h-5" />,
      accent: 'green',
    },
    {
      key: 'hideShorts',
      label: 'Tanpa Shorts',
      active: profile.hideShorts,
      icon: <Flame className="w-5 h-5" />,
      accent: 'primary',
    },
    {
      key: 'hideRelated',
      label: 'Tutup Samping',
      active: profile.hideRelated,
      icon: <PanelRightClose className="w-5 h-5" />,
      accent: 'primary',
    },
    {
      key: 'hideComments',
      label: 'Tutup Komentar',
      active: profile.hideComments,
      icon: <MessageSquareOff className="w-5 h-5" />,
      accent: 'primary',
    },
    {
      key: 'showDislikes',
      label: 'Return Dislike',
      active: profile.showDislikes,
      icon: <ThumbsDown className="w-5 h-5" />,
      accent: 'primary',
    },
    {
      key: 'audioMode',
      label: 'Mode Audio',
      active: profile.audioMode,
      icon: <Headphones className="w-5 h-5" />,
      accent: 'primary',
    },
    {
      key: 'ambilightEnabled',
      label: 'Ambilight',
      active: profile.ambilightEnabled,
      icon: <Sparkles className="w-5 h-5" />,
      accent: 'primary',
    },
  ];

  const toggleCategory = (cat: SponsorCategory) => {
    const exists = profile.sponsorCategories.includes(cat);
    const next = exists
      ? profile.sponsorCategories.filter((c) => c !== cat)
      : [...profile.sponsorCategories, cat];
    onUpdate({ sponsorCategories: next });
  };

  return (
    <div className="space-y-6">
      {/* Compact Visual Header + SponsorBlock Cumulative Savings Stats */}
      <div className="relative rounded-2xl overflow-hidden border border-[#26262C] min-h-[124px] flex flex-wrap items-end justify-between gap-4 p-5">
        <img
          src={VISUAL_ASSETS.heroBackdrop}
          alt="Control Deck Backdrop"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#09090B] via-[#09090B]/75 to-[#09090B]/40" />

        <div className="relative z-10 flex items-center gap-3.5">
          <img
            src={VISUAL_ASSETS.avatars[profile.avatarKey]}
            alt={profile.name}
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-xl object-cover border-2 border-[var(--primary)]"
          />
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-white">
              Ekstensi · {profile.name}
            </h1>
            <p className="text-xs text-[#A1A1AA] font-mono-num">
              Alt+{profile.shortcutIndex} · {tiles.filter((t) => t.active).length}/{tiles.length} aktif
            </p>
          </div>
        </div>

        {/* Real Cumulative SponsorBlock Savings for this Profile */}
        <div className="relative z-10 flex items-center gap-5 px-4 py-2.5 rounded-xl bg-black/65 border border-white/10 backdrop-blur-sm">
          <div>
            <p className="text-[11px] text-[#A1A1AA]">Waktu Dihemat</p>
            <p className="font-mono-num text-base font-semibold text-[#4ADE80]">
              {formatSavedDuration(profile.sponsorSkippedSec)}
            </p>
          </div>
          <div className="w-px h-7 bg-white/15" />
          <div>
            <p className="text-[11px] text-[#A1A1AA]">Segmen Dilewati</p>
            <p className="font-mono-num text-base font-semibold text-[#F4F4F5]">
              {profile.sponsorSkippedCount}
            </p>
          </div>
        </div>
      </div>

      {/* Tactile Visual Switch Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {tiles.map((tile) => {
          const isGreen = tile.accent === 'green';
          return (
            <button
              key={tile.key}
              type="button"
              onClick={() => onUpdate({ [tile.key]: !tile.active } as Partial<ProfileExtensions>)}
              className={`group relative flex flex-col justify-between p-4 min-h-[112px] rounded-2xl border text-left transition-all duration-150 active:scale-[0.98] ${
                tile.active
                  ? isGreen
                    ? 'bg-[#121A14] border-[#16A34A]/50 text-[#F4F4F5]'
                    : 'bg-[#161217] border-[var(--primary)]/60 text-[#F4F4F5]'
                  : 'bg-[#121215] border-[#26262C] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#F4F4F5]'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                    tile.active
                      ? isGreen
                        ? 'bg-[#16A34A]/20 text-[#4ADE80]'
                        : 'bg-[var(--primary)]/20 text-[var(--primary)]'
                      : 'bg-[#18181C] text-[#A1A1AA]'
                  }`}
                >
                  {tile.icon}
                </div>
                <span
                  className={`text-[11px] font-mono-num font-medium ${
                    tile.active
                      ? isGreen
                        ? 'text-[#4ADE80]'
                        : 'text-[var(--primary)]'
                      : 'text-[#71717A]'
                  }`}
                >
                  {tile.active ? 'ON' : 'OFF'}
                </span>
              </div>
              <span className="font-display text-sm font-semibold mt-4">{tile.label}</span>
            </button>
          );
        })}
      </div>

      {/* SponsorBlock Categories */}
      <div className="rounded-2xl bg-[#121215] border border-[#26262C] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#F4F4F5]">
            <EyeOff className="w-4 h-4 text-[#16A34A]" />
            Segmen SponsorBlock
          </span>
          <span className="text-xs font-mono-num text-[#A1A1AA]">
            {profile.sponsorCategories.length} dipilih
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {ALL_CATEGORIES.map((cat) => {
            const active = profile.sponsorCategories.includes(cat);
            const meta = SPONSOR_CATEGORY_META[cat];
            return (
              <button
                key={cat}
                type="button"
                onClick={() => toggleCategory(cat)}
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 transition-colors ${
                  active
                    ? 'bg-[#18181C] border-[#3F3F46] text-[#F4F4F5]'
                    : 'bg-[#09090B] border-[#26262C]/70 text-[#71717A] hover:text-[#A1A1AA]'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0 transition-opacity"
                  style={{ backgroundColor: meta.color, opacity: active ? 1 : 0.25 }}
                />
                <span className="truncate">{meta.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Speed & Focus Timer Defaults */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#121215] border border-[#26262C] p-4 space-y-3">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#F4F4F5]">
            <Gauge className="w-4 h-4 text-[var(--primary)]" />
            Kecepatan Default
          </span>
          <div className="grid grid-cols-6 gap-1.5">
            {DEFAULT_SPEEDS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => onUpdate({ defaultSpeed: spd })}
                className={`h-10 rounded-xl font-mono-num text-xs font-medium transition-colors ${
                  profile.defaultSpeed === spd
                    ? 'bg-[var(--primary)] text-white'
                    : 'bg-[#18181C] text-[#A1A1AA] hover:text-white'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-[#121215] border border-[#26262C] p-4 space-y-3">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#F4F4F5]">
            <Clock className="w-4 h-4 text-[#D97706]" />
            Timer Fokus
          </span>
          <div className="grid grid-cols-5 gap-1.5">
            {FOCUS_PRESETS.map((min) => (
              <button
                key={min}
                type="button"
                onClick={() => onUpdate({ focusTimerMinutes: min })}
                className={`h-10 rounded-xl font-mono-num text-xs font-medium transition-colors ${
                  profile.focusTimerMinutes === min
                    ? 'bg-[#D97706] text-white'
                    : 'bg-[#18181C] text-[#A1A1AA] hover:text-white'
                }`}
              >
                {min === 0 ? 'Off' : `${min}m`}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
