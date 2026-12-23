import React, { useState } from 'react';
import { Bookmark, Check, Play } from 'lucide-react';
import type { VideoItem } from '../types';

interface VideoCardProps {
  video: VideoItem;
  onSelect: (video: VideoItem) => void;
  onQuickSave?: (video: VideoItem) => void;
  isSaved?: boolean;
  progressPercent?: number;
  compact?: boolean;
  active?: boolean;
}

export const VideoCard: React.FC<VideoCardProps> = ({
  video,
  onSelect,
  onQuickSave,
  isSaved = false,
  progressPercent,
  compact = false,
  active = false,
}) => {
  const [imgError, setImgError] = useState(false);

  if (compact) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(video)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(video);
          }
        }}
        className={`group flex gap-2.5 p-1.5 rounded-xl cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
          active ? 'bg-[#18181C] ring-1 ring-[var(--primary)]/60' : 'hover:bg-[#141418]'
        }`}
      >
        <div className="relative w-40 shrink-0 aspect-video rounded-lg overflow-hidden bg-[#18181C]">
          {!imgError && video.thumbnail ? (
            <img
              src={video.thumbnail}
              alt={video.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-[#18181C] text-[#A1A1AA]">
              <Play className="w-5 h-5" />
            </div>
          )}
          {video.durationLabel && (
            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[11px] font-mono-num bg-black/85 text-[#F4F4F5] rounded">
              {video.durationLabel}
            </span>
          )}
          {typeof progressPercent === 'number' && progressPercent > 2 && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-white/20">
              <div
                className="h-full bg-[var(--primary)]"
                style={{ width: `${Math.min(100, progressPercent)}%` }}
              />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 flex flex-col justify-between py-0.5">
          <h3 className="text-[13px] font-medium leading-snug text-[#F4F4F5] line-clamp-2 group-hover:text-white">
            {video.title}
          </h3>
          <div className="mt-1 space-y-0.5 text-[11px] text-[#A1A1AA]">
            <p className="truncate">{video.channelName}</p>
            {(video.viewsLabel || video.publishedLabel) && (
              <p className="truncate tabular-nums">
                {[video.viewsLabel, video.publishedLabel].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <article className="group flex flex-col">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(video)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(video);
          }
        }}
        className="relative aspect-video w-full rounded-xl overflow-hidden bg-[#121215] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
      >
        {!imgError && video.thumbnail ? (
          <img
            src={video.thumbnail}
            alt={video.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#18181C] to-[#09090B]">
            <Play className="w-8 h-8 text-[#A1A1AA]" />
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-60 group-hover:opacity-85 transition-opacity duration-150" />

        {video.durationLabel && (
          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 text-[11px] font-mono-num font-medium bg-black/85 text-[#F4F4F5] rounded">
            {video.durationLabel}
          </span>
        )}

        {onQuickSave && (
          <button
            type="button"
            title={isSaved ? 'Tersimpan di Tonton Nanti' : 'Simpan ke Tonton Nanti'}
            aria-label="Simpan ke Tonton Nanti"
            onClick={(e) => {
              e.stopPropagation();
              onQuickSave(video);
            }}
            className={`absolute top-2 right-2 w-9 h-9 rounded-lg flex items-center justify-center transition-all duration-150 ${
              isSaved
                ? 'bg-[var(--primary)] text-white opacity-100'
                : 'bg-black/75 text-[#F4F4F5] opacity-0 group-hover:opacity-100 hover:bg-black'
            }`}
          >
            {isSaved ? <Check className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
          </button>
        )}

        {typeof progressPercent === 'number' && progressPercent > 2 && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
            <div
              className="h-full bg-[var(--primary)]"
              style={{ width: `${Math.min(100, progressPercent)}%` }}
            />
          </div>
        )}
      </div>

      <div
        onClick={() => onSelect(video)}
        className="mt-2.5 flex flex-col gap-1 cursor-pointer px-0.5"
      >
        <h3 className="text-[14px] font-medium leading-snug text-[#F4F4F5] line-clamp-2 group-hover:text-white transition-colors">
          {video.title}
        </h3>
        <div className="flex items-center gap-1.5 text-[12px] text-[#A1A1AA] truncate">
          <span className="truncate">{video.channelName}</span>
          {video.viewsLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums shrink-0">{video.viewsLabel}</span>
            </>
          )}
          {video.publishedLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">{video.publishedLabel}</span>
            </>
          )}
        </div>
      </div>
    </article>
  );
};
