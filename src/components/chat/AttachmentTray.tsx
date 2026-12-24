import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Image as ImageIcon, X } from 'lucide-react';

interface AttachmentTrayProps {
  images: string[];
  maxImages: number;
  onRemove: (index: number) => void;
  onClearAll: () => void;
}

const SCROLL_STEP_PX = 260;

/**
 * Single-row scrollable attachment tray displayed above the chat command bar
 * with live image count, per-image index badges, scroll buttons, wheel/drag panning, and Clear all.
 */
export const AttachmentTray: React.FC<AttachmentTrayProps> = ({
  images,
  maxImages,
  onRemove,
  onClearAll,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{ active: boolean; startX: number; startScrollLeft: number }>({
    active: false,
    startX: 0,
    startScrollLeft: 0,
  });

  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    updateScrollState();
    const rafId = window.requestAnimationFrame(updateScrollState);
    const el = trackRef.current;
    if (!el) {
      return () => window.cancelAnimationFrame(rafId);
    }

    const handleResize = () => updateScrollState();
    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };

    window.addEventListener('resize', handleResize);
    el.addEventListener('wheel', handleWheel, { passive: false });

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateScrollState);
      observer.observe(el);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      el.removeEventListener('wheel', handleWheel);
      observer?.disconnect();
    };
  }, [images.length, updateScrollState]);

  const scrollByDirection = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    if (typeof el.scrollBy === 'function') {
      el.scrollBy({ left: direction * SCROLL_STEP_PX, behavior: 'smooth' });
    } else {
      el.scrollLeft += direction * SCROLL_STEP_PX;
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;
    const el = trackRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;

    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
    };
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const el = trackRef.current;
    if (!el) return;
    const delta = e.clientX - dragStateRef.current.startX;
    el.scrollLeft = dragStateRef.current.startScrollLeft - delta;
  };

  const endDrag = () => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
  };

  if (images.length === 0) return null;

  const isAtLimit = images.length >= maxImages;
  const imageLabel = images.length === 1 ? 'image' : 'images';

  return (
    <div
      dir="ltr"
      className="mb-2.5 rounded-2xl bg-white/90 dark:bg-[#15161f]/90 backdrop-blur-xl border border-zinc-200/80 dark:border-white/10 shadow-lg shadow-black/5 dark:shadow-black/40 p-2.5 animate-fade-in"
      aria-label="Attached images tray"
    >
      {/* Header: Count indicator, limit badge, scroll controls, Clear all */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-zinc-200/70 dark:border-white/[0.07] px-0.5">
        <div className="flex items-center gap-2 min-w-0">
          <ImageIcon
            aria-hidden="true"
            className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 flex-shrink-0"
          />
          <span className="text-xs font-medium text-zinc-700 dark:text-zinc-200 tabular-nums whitespace-nowrap">
            {images.length} / {maxImages} {imageLabel}
          </span>
          {isAtLimit && (
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 whitespace-nowrap flex-shrink-0">
              Per-message limit
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            type="button"
            onClick={() => scrollByDirection(-1)}
            disabled={!canScrollLeft}
            aria-label="Scroll attachments left"
            title="Scroll left"
            className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors ${
              canScrollLeft
                ? 'text-zinc-600 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-white cursor-pointer'
                : 'text-zinc-300 dark:text-zinc-600 cursor-not-allowed'
            }`}
          >
            <ChevronLeft aria-hidden="true" className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => scrollByDirection(1)}
            disabled={!canScrollRight}
            aria-label="Scroll attachments right"
            title="Scroll right"
            className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors ${
              canScrollRight
                ? 'text-zinc-600 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-white cursor-pointer'
                : 'text-zinc-300 dark:text-zinc-600 cursor-not-allowed'
            }`}
          >
            <ChevronRight aria-hidden="true" className="w-3.5 h-3.5" />
          </button>

          <span className="mx-1 h-3.5 w-px bg-zinc-200 dark:bg-white/10" aria-hidden="true" />

          <button
            type="button"
            onClick={onClearAll}
            className="px-2 py-0.5 rounded-lg text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 whitespace-nowrap transition-colors cursor-pointer"
          >
            Clear all
          </button>
        </div>
      </div>

      {/* Single-row horizontal thumbnail strip */}
      <div
        ref={trackRef}
        onScroll={updateScrollState}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={endDrag}
        onMouseLeave={endDrag}
        className={`flex flex-nowrap items-center gap-2.5 overflow-x-auto pb-1.5 select-none ${
          isDragging ? 'cursor-grabbing' : canScrollLeft || canScrollRight ? 'cursor-grab' : ''
        }`}
      >
        {images.map((img, i) => (
          <div
            key={`${i}-${img.slice(0, 32)}`}
            className="relative flex-shrink-0 w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-zinc-200/90 dark:border-white/15 bg-zinc-100 dark:bg-black/50 shadow-sm hover:border-indigo-400/70 dark:hover:border-indigo-400/50 transition-colors"
          >
            <img
              src={img}
              alt={`Attachment ${i + 1}`}
              draggable={false}
              className="w-full h-full object-cover pointer-events-none"
            />
            <span
              aria-hidden="true"
              className="absolute bottom-1 left-1 min-w-[18px] h-[18px] px-1 rounded-md bg-black/70 backdrop-blur-sm text-[10px] font-semibold text-white tabular-nums flex items-center justify-center leading-none"
            >
              {i + 1}
            </span>
            <button
              type="button"
              onClick={() => onRemove(i)}
              aria-label={`Remove attachment ${i + 1}`}
              title={`Remove image ${i + 1}`}
              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 text-white hover:bg-red-500 transition-colors flex items-center justify-center shadow-sm cursor-pointer"
            >
              <X aria-hidden="true" className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
