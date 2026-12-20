import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-react';

interface MessageImageSliderProps {
  images: string[];
  hasTextBelow: boolean;
  onImageClick?: (url: string) => void;
}

const SLIDER_STEP_PX = 240;
const DRAG_CLICK_THRESHOLD_PX = 5;

/**
 * Displays sent user images cleanly inside a chat bubble:
 * a crisp card for a single image, or a compact horizontal slider for multiple images.
 */
export const MessageImageSlider: React.FC<MessageImageSliderProps> = ({
  images,
  hasTextBelow,
  onImageClick,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startScrollLeft: number;
  }>({
    active: false,
    moved: false,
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
    if (images.length < 2) return;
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
      el.scrollBy({ left: direction * SLIDER_STEP_PX, behavior: 'smooth' });
    } else {
      el.scrollLeft += direction * SLIDER_STEP_PX;
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = trackRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
    };
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const el = trackRef.current;
    if (!el) return;
    const delta = e.clientX - dragRef.current.startX;
    if (Math.abs(delta) > DRAG_CLICK_THRESHOLD_PX) {
      dragRef.current.moved = true;
    }
    el.scrollLeft = dragRef.current.startScrollLeft - delta;
  };

  const endDrag = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setIsDragging(false);
  };

  if (images.length === 0) return null;

  if (images.length === 1) {
    return (
      <div className={hasTextBelow ? 'mb-2.5' : ''}>
        <button
          type="button"
          onClick={() => onImageClick?.(images[0])}
          aria-label="View attached image"
          className="block rounded-xl overflow-hidden border border-zinc-300/80 dark:border-white/15 max-w-[260px] sm:max-w-[300px] max-h-[220px] bg-black/5 dark:bg-black/30 shadow-sm hover:opacity-95 transition-opacity cursor-pointer"
        >
          <img
            src={images[0]}
            alt="Attachment"
            className="w-full h-full max-h-[220px] object-cover block"
          />
        </button>
      </div>
    );
  }

  const cardSizeClass =
    images.length <= 3 ? 'w-28 h-24 sm:w-32 sm:h-24' : 'w-24 h-24 sm:w-[104px] sm:h-[104px]';

  return (
    <div dir="ltr" className={`w-full max-w-full ${hasTextBelow ? 'mb-2.5' : ''}`}>
      {/* Compact slider header with image count and navigation arrows */}
      <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-zinc-300/60 dark:border-white/10">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
          <ImageIcon
            aria-hidden="true"
            className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 flex-shrink-0"
          />
          <span>{images.length} images</span>
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            type="button"
            onClick={() => scrollByDirection(-1)}
            disabled={!canScrollLeft}
            aria-label="Previous message images"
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
            aria-label="Next message images"
            title="Scroll right"
            className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors ${
              canScrollRight
                ? 'text-zinc-600 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-white cursor-pointer'
                : 'text-zinc-300 dark:text-zinc-600 cursor-not-allowed'
            }`}
          >
            <ChevronRight aria-hidden="true" className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Single-row horizontal image slider */}
      <div
        ref={trackRef}
        onScroll={updateScrollState}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={endDrag}
        onMouseLeave={endDrag}
        aria-label="Message image slider"
        className={`flex flex-nowrap items-center gap-2 overflow-x-auto pb-1.5 select-none ${
          isDragging ? 'cursor-grabbing' : canScrollLeft || canScrollRight ? 'cursor-grab' : ''
        }`}
      >
        {images.map((img, i) => (
          <button
            key={`${i}-${img.slice(0, 32)}`}
            type="button"
            onClick={() => {
              if (dragRef.current.moved) {
                dragRef.current.moved = false;
                return;
              }
              onImageClick?.(img);
            }}
            aria-label={`View attached image ${i + 1}`}
            title={`Open image ${i + 1}`}
            className={`relative flex-shrink-0 ${cardSizeClass} rounded-xl overflow-hidden border border-zinc-300/80 dark:border-white/15 bg-black/10 dark:bg-black/40 shadow-sm hover:border-indigo-400/70 dark:hover:border-indigo-400/50 transition-colors cursor-pointer`}
          >
            <img
              src={img}
              alt={`Attachment ${i + 1}`}
              draggable={false}
              className="w-full h-full object-cover block pointer-events-none"
            />
            <span
              aria-hidden="true"
              className="absolute bottom-1 left-1 min-w-[18px] h-[18px] px-1 rounded-md bg-black/70 backdrop-blur-sm text-[10px] font-semibold text-white tabular-nums flex items-center justify-center leading-none"
            >
              {i + 1}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};
