import React, { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { AVATAR_OPTIONS, VISUAL_ASSETS } from '../lib/assets';
import type { AvatarKey, YouTubeProfile } from '../types';

interface ProfileModalProps {
  open: boolean;
  profiles: YouTubeProfile[];
  activeProfileId: string;
  onClose: () => void;
  onSwitch: (id: string) => void;
  onCreate: (input: {
    name: string;
    avatarKey: AvatarKey;
    homeTopic: string;
    preset: 'standard' | 'focus' | 'music';
  }) => void;
  onDelete: (id: string) => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  profiles,
  activeProfileId,
  onClose,
  onSwitch,
  onCreate,
  onDelete,
}) => {
  const [name, setName] = useState('');
  const [avatarKey, setAvatarKey] = useState<AvatarKey>('personal');
  const [homeTopic, setHomeTopic] = useState('');
  const [preset, setPreset] = useState<'standard' | 'focus' | 'music'>('standard');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onCreate({
      name: name.trim(),
      avatarKey,
      homeTopic: homeTopic.trim() || name.trim(),
      preset,
    });
    setName('');
    setHomeTopic('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#121215] border border-[#26262C] p-5 space-y-5 max-h-[88vh] overflow-y-auto"
      >
        <div className="w-10 h-1 rounded-full bg-[#3F3F46] mx-auto sm:hidden" />

        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#F4F4F5]">Profil Akun</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-9 h-9 rounded-xl bg-[#18181C] hover:bg-[#222228] text-[#A1A1AA] hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Visual Quick Switcher Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {profiles.map((p, idx) => {
            const isActive = p.id === activeProfileId;
            return (
              <div
                key={p.id}
                className={`relative group rounded-2xl overflow-hidden border transition-all ${
                  isActive ? 'border-[#E11D48] ring-1 ring-[#E11D48]' : 'border-[#26262C] hover:border-[#3F3F46]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSwitch(p.id);
                    onClose();
                  }}
                  className="w-full text-left"
                >
                  <div className="relative aspect-square w-full bg-[#09090B]">
                    <img
                      src={VISUAL_ASSETS.avatars[p.avatarKey]}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 text-[10px] font-mono-num bg-black/75 text-[#F4F4F5] rounded">
                      Alt+{idx + 1}
                    </span>
                    <span className="absolute bottom-2 left-2.5 right-2 text-xs font-semibold text-white truncate">
                      {p.name}
                    </span>
                  </div>
                </button>
                {profiles.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDelete(p.id)}
                    aria-label={`Hapus ${p.name}`}
                    className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-black/75 hover:bg-[#E11D48] text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Create New Profile Form */}
        <form onSubmit={handleSubmit} className="pt-4 border-t border-[#26262C] space-y-3.5">
          <h3 className="text-xs font-semibold text-[#A1A1AA]">Tambah Profil Baru</h3>

          <div className="grid grid-cols-4 gap-2">
            {AVATAR_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setAvatarKey(opt.key)}
                className={`relative aspect-square rounded-xl overflow-hidden border-2 transition-all ${
                  avatarKey === opt.key ? 'border-[#E11D48] scale-[1.02]' : 'border-transparent opacity-65 hover:opacity-100'
                }`}
              >
                <img src={opt.src} alt={opt.label} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama profil (mis. Belajar)"
              className="h-11 px-3.5 rounded-xl bg-[#09090B] border border-[#26262C] text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-[#E11D48]"
            />
            <input
              type="text"
              maxLength={80}
              value={homeTopic}
              onChange={(e) => setHomeTopic(e.target.value)}
              placeholder="Topik beranda (opsional)"
              className="h-11 px-3.5 rounded-xl bg-[#09090B] border border-[#26262C] text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-[#E11D48]"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'standard', label: 'Standar' },
                { id: 'focus', label: 'Fokus' },
                { id: 'music', label: 'Audio' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPreset(opt.id)}
                className={`h-10 rounded-xl text-xs font-medium border transition-colors ${
                  preset === opt.id
                    ? 'bg-[#E11D48]/15 border-[#E11D48] text-white'
                    : 'bg-[#09090B] border-[#26262C] text-[#A1A1AA] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-white text-sm font-semibold transition-colors"
          >
            Buat Profil
          </button>
        </form>
      </div>
    </div>
  );
};
