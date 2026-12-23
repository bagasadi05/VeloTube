import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallTrigger: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Pasang ke Android / Layar Utama"
        className={`flex items-center justify-center gap-2 rounded-xl border border-[#26262C] bg-[#18181C] hover:bg-[#222228] text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'w-10 h-10' : 'h-10 px-3.5 text-xs font-medium'
        }`}
      >
        <Download className="w-4 h-4 text-[var(--primary)] shrink-0" />
        {!compact && <span>Pasang App</span>}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#121215] border border-[#26262C] p-5 space-y-4"
          >
            <div className="w-10 h-1 rounded-full bg-[#3F3F46] mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[var(--primary)]/15 text-[var(--primary)] flex items-center justify-center">
                  <Smartphone className="w-4 h-4" />
                </div>
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">Pasang VeloTube</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-8 h-8 rounded-lg bg-[#18181C] text-[#A1A1AA] hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-xs text-[#A1A1AA] leading-relaxed">
                <li>1. Ketuk tombol <strong className="text-white">Share</strong> di Safari.</li>
                <li>2. Pilih <strong className="text-white">Add to Home Screen</strong>.</li>
              </ol>
            ) : (
              <ol className="space-y-2 text-xs text-[#A1A1AA] leading-relaxed">
                <li>1. Buka menu <strong className="text-white">⋮</strong> di Chrome Android.</li>
                <li>2. Pilih <strong className="text-white">Install App / Tambahkan ke Layar Utama</strong> agar berjalan layar penuh seperti aplikasi native.</li>
                <li>3. Untuk membungkus menjadi file <strong className="text-white">.APK</strong>, tempel URL aplikasi ini di <span className="text-[#F4F4F5] font-mono-num">pwabuilder.com</span>.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full h-10 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold transition-colors"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 px-3 py-2 rounded-xl bg-[#D97706] text-[#09090B] text-xs font-semibold shadow-lg">
      <WifiOff className="w-4 h-4" />
      <span>Offline · Data tersimpan dipakai</span>
    </div>
  );
};
