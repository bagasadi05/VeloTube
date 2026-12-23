import React, { useRef, useState } from 'react';
import { Download, Pencil, Trash2, Upload, X } from 'lucide-react';
import { ACCENT_OPTIONS, ACCENT_THEMES, AVATAR_OPTIONS, VISUAL_ASSETS } from '../lib/assets';
import { formatSavedDuration } from '../lib/youtubeApi';
import type { AccentKey, AvatarKey, YouTubeProfile } from '../types';

interface ProfileModalProps {
  open: boolean;
  profiles: YouTubeProfile[];
  activeProfileId: string;
  onClose: () => void;
  onSwitch: (id: string) => void;
  onCreate: (input: {
    name: string;
    avatarKey: AvatarKey;
    accentColor: AccentKey;
    homeTopic: string;
    preset: 'standard' | 'focus' | 'music';
  }) => void;
  onEdit: (
    profileId: string,
    patch: { name: string; avatarKey: AvatarKey; accentColor: AccentKey; homeTopic: string }
  ) => void;
  onDelete: (id: string) => void;
  onExportJson: () => void;
  onImportJson: (raw: string) => Promise<boolean>;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  profiles,
  activeProfileId,
  onClose,
  onSwitch,
  onCreate,
  onEdit,
  onDelete,
  onExportJson,
  onImportJson,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [avatarKey, setAvatarKey] = useState<AvatarKey>('personal');
  const [accentColor, setAccentColor] = useState<AccentKey>('crimson');
  const [homeTopic, setHomeTopic] = useState('');
  const [preset, setPreset] = useState<'standard' | 'focus' | 'music'>('standard');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const startEdit = (p: YouTubeProfile) => {
    setEditingId(p.id);
    setName(p.name);
    setAvatarKey(p.avatarKey);
    setAccentColor(p.accentColor);
    setHomeTopic(p.homeTopic);
  };

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setAvatarKey('personal');
    setAccentColor('crimson');
    setHomeTopic('');
    setPreset('standard');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (editingId) {
      onEdit(editingId, {
        name: name.trim(),
        avatarKey,
        accentColor,
        homeTopic: homeTopic.trim() || 'trending indonesia',
      });
      resetForm();
    } else {
      onCreate({
        name: name.trim(),
        avatarKey,
        accentColor,
        homeTopic: homeTopic.trim() || name.trim(),
        preset,
      });
      resetForm();
      onClose();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const ok = await onImportJson(text);
    e.target.value = '';
    if (ok) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#121215] border border-[#26262C] p-5 space-y-5 max-h-[90vh] overflow-y-auto"
      >
        <div className="w-10 h-1 rounded-full bg-[#3F3F46] mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[#F4F4F5]">Profil Akun</h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onExportJson}
              title="Ekspor profil JSON"
              className="h-9 px-2.5 rounded-xl bg-[#18181C] hover:bg-[#222228] text-xs font-medium text-[#F4F4F5] inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Impor profil JSON"
              className="h-9 px-2.5 rounded-xl bg-[#18181C] hover:bg-[#222228] text-xs font-medium text-[#F4F4F5] inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Impor</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="w-9 h-9 rounded-xl bg-[#18181C] hover:bg-[#222228] text-[#A1A1AA] hover:text-white flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Visual Quick Switcher Grid with Accent Ring & Edit/Delete */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {profiles.map((p, idx) => {
            const isActive = p.id === activeProfileId;
            const accentHex = (ACCENT_THEMES[p.accentColor] || ACCENT_THEMES.crimson).hex;
            return (
              <div
                key={p.id}
                className="relative group rounded-2xl overflow-hidden border transition-all"
                style={{
                  borderColor: isActive ? accentHex : '#26262C',
                  boxShadow: isActive ? `0 0 0 1px ${accentHex}` : undefined,
                }}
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
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 text-[10px] font-mono-num bg-black/75 text-[#F4F4F5] rounded">
                      Alt+{idx + 1}
                    </span>
                    <div className="absolute bottom-2 left-2.5 right-2">
                      <p className="text-xs font-semibold text-white truncate">{p.name}</p>
                      {p.sponsorSkippedSec > 0 && (
                        <p className="text-[10px] font-mono-num text-[#4ADE80]">
                          -{formatSavedDuration(p.sponsorSkippedSec)}
                        </p>
                      )}
                    </div>
                  </div>
                </button>

                <div className="absolute top-2 right-2 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => startEdit(p)}
                    aria-label={`Edit ${p.name}`}
                    className="w-7 h-7 rounded-lg bg-black/80 hover:bg-[#27272A] text-white flex items-center justify-center"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  {profiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDelete(p.id)}
                      aria-label={`Hapus ${p.name}`}
                      className="w-7 h-7 rounded-lg bg-black/80 hover:bg-[#E11D48] text-white flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Create or Edit Profile Form */}
        <form onSubmit={handleSubmit} className="pt-4 border-t border-[#26262C] space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#A1A1AA]">
              {editingId ? 'Edit Profil' : 'Tambah Profil Baru'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-[#A1A1AA] hover:text-white"
              >
                Batal Edit
              </button>
            )}
          </div>

          {/* Visual Avatar Picker */}
          <div className="grid grid-cols-4 gap-2">
            {AVATAR_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setAvatarKey(opt.key)}
                className={`relative aspect-square rounded-xl overflow-hidden border-2 transition-all ${
                  avatarKey === opt.key ? 'scale-[1.02]' : 'border-transparent opacity-65 hover:opacity-100'
                }`}
                style={{
                  borderColor:
                    avatarKey === opt.key ? ACCENT_THEMES[accentColor].hex : 'transparent',
                }}
              >
                <img src={opt.src} alt={opt.label} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>

          {/* Unique Per-Profile Accent Color Picker */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#A1A1AA]">Warna Aksen</span>
            <div className="flex items-center gap-2">
              {ACCENT_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setAccentColor(opt.key)}
                  title={opt.label}
                  aria-label={opt.label}
                  className={`w-7 h-7 rounded-full transition-transform ${
                    accentColor === opt.key ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#121215]' : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: opt.hex }}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama profil (mis. Belajar)"
              className="h-11 px-3.5 rounded-xl bg-[#09090B] border border-[#26262C] text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-[var(--primary)]"
            />
            <input
              type="text"
              maxLength={80}
              value={homeTopic}
              onChange={(e) => setHomeTopic(e.target.value)}
              placeholder="Topik beranda (mis. teknologi id)"
              className="h-11 px-3.5 rounded-xl bg-[#09090B] border border-[#26262C] text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-[var(--primary)]"
            />
          </div>

          {!editingId && (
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
                      ? 'bg-[var(--primary)]/15 border-[var(--primary)] text-white'
                      : 'bg-[#09090B] border-[#26262C] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-[var(--primary)] text-white text-sm font-semibold transition-opacity hover:opacity-90"
          >
            {editingId ? 'Simpan Perubahan' : 'Buat Profil'}
          </button>
        </form>
      </div>
    </div>
  );
};
