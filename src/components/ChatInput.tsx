import React, { useState, useRef, useEffect } from 'react';
import { ArrowUp, Paperclip, Square, X } from 'lucide-react';
import { AttachmentTray } from './chat/AttachmentTray';

export const MAX_IMAGES_PER_MESSAGE = 15;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

function readFileAsDataUrl(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      resolve(typeof event.target?.result === 'string' ? event.target.result : null);
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

interface ChatInputProps {
  onSendMessage: (text: string, images?: string[]) => void;
  onStopGenerating?: () => void;
  isLoading: boolean;
}

export const ChatInput: React.FC<ChatInputProps> = ({
  onSendMessage,
  onStopGenerating,
  isLoading,
}) => {
  const [input, setInput] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isWrappedMultiLine, setIsWrappedMultiLine] = useState(false);
  const [isCompactPlaceholder, setIsCompactPlaceholder] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 639px)').matches
  );

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const batchVersionRef = useRef(0);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const syncCompact = () => setIsCompactPlaceholder(mq.matches);
    syncCompact();
    mq.addEventListener('change', syncCompact);
    return () => mq.removeEventListener('change', syncCompact);
  }, []);

  // Auto resize textarea smoothly and detect soft-wrapped multi-line content
  useEffect(() => {
    const resizeTextarea = () => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = 'auto';
      const scrollH = el.scrollHeight;
      el.style.height = `${Math.min(scrollH, 160)}px`;
      setIsWrappedMultiLine(scrollH > 46);
    };

    resizeTextarea();
    window.addEventListener('resize', resizeTextarea);
    return () => window.removeEventListener('resize', resizeTextarea);
  }, [input, isCompactPlaceholder]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSend = () => {
    const textToSend = input.trim();
    if ((!textToSend && images.length === 0) || isLoading) return;

    batchVersionRef.current += 1;
    onSendMessage(textToSend, images.length > 0 ? images : undefined);
    setInput('');
    setImages([]);
    setFileError(null);
    setIsWrappedMultiLine(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setFileError(null);
    const remainingSlots = MAX_IMAGES_PER_MESSAGE - images.length;

    if (remainingSlots <= 0) {
      setFileError(
        `Maximum ${MAX_IMAGES_PER_MESSAGE} images per message reached. Send this message or remove an image to attach more.`
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const validFiles: File[] = [];
    let firstValidationError: string | null = null;

    Array.from(files).forEach((file) => {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        if (!firstValidationError) {
          firstValidationError = `Unsupported format for "${file.name}". Allowed: PNG, JPEG, WebP, GIF.`;
        }
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        if (!firstValidationError) {
          firstValidationError = `Image "${file.name}" is too large (max 10 MB).`;
        }
        return;
      }
      validFiles.push(file);
    });

    const acceptedFiles = validFiles.slice(0, remainingSlots);
    const skippedForCap = validFiles.length - acceptedFiles.length;

    if (skippedForCap > 0) {
      setFileError(
        `Attached ${acceptedFiles.length} of ${validFiles.length} images (max ${MAX_IMAGES_PER_MESSAGE} per message). You can send more in your next message.`
      );
    } else if (firstValidationError) {
      setFileError(firstValidationError);
    }

    if (acceptedFiles.length > 0) {
      const readVersion = batchVersionRef.current;
      void Promise.all(acceptedFiles.map(readFileAsDataUrl)).then((results) => {
        if (batchVersionRef.current !== readVersion) return;
        const loaded = results.filter((item): item is string => Boolean(item));
        if (loaded.length === 0) return;
        setImages((prev) => {
          const slotsLeft = MAX_IMAGES_PER_MESSAGE - prev.length;
          if (slotsLeft <= 0) return prev;
          return [...prev, ...loaded.slice(0, slotsLeft)];
        });
      });
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
    setFileError(null);
  };

  const clearAllImages = () => {
    batchVersionRef.current += 1;
    setImages([]);
    setFileError(null);
  };

  const canSend = (input.trim().length > 0 || images.length > 0) && !isLoading;
  const isAtImageLimit = images.length >= MAX_IMAGES_PER_MESSAGE;
  const isMultiLine = isWrappedMultiLine || input.includes('\n');

  return (
    <div className="flex-shrink-0 w-full max-w-3xl mx-auto px-3 sm:px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-4">
      {/* File Size / Limit Error Alert */}
      {fileError && (
        <div
          role="alert"
          className="mb-2 px-4 py-2 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-300 text-xs flex items-center justify-between gap-2 animate-fade-in"
        >
          <span>{fileError}</span>
          <button
            type="button"
            onClick={() => setFileError(null)}
            aria-label="Dismiss error"
            title="Dismiss"
            className="text-red-500 hover:text-red-700 dark:hover:text-white flex-shrink-0"
          >
            <X aria-hidden="true" className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Scrollable Image Tray Floating Above Command Bar */}
      <AttachmentTray
        images={images}
        maxImages={MAX_IMAGES_PER_MESSAGE}
        onRemove={removeImage}
        onClearAll={clearAllImages}
      />

      {/* Prompt input container */}
      <div className="relative group/bar">
        {/* Ambient Halo Glow */}
        <div className="absolute -inset-1 rounded-[34px] bg-gradient-to-r from-indigo-500/20 via-purple-500/15 to-cyan-500/15 dark:from-indigo-500/30 dark:via-purple-500/20 dark:to-cyan-400/20 blur-xl opacity-60 group-focus-within/bar:opacity-100 group-focus-within/bar:scale-[1.01] transition-all duration-300 pointer-events-none -z-10" />

        <div className="relative bg-white/95 dark:bg-[#15161f]/95 backdrop-blur-2xl shadow-xl shadow-black/5 dark:shadow-[0_12px_36px_rgba(0,0,0,0.5)] rounded-[28px] p-2 px-3 transition-all duration-200 focus-within:ring-2 focus-within:ring-indigo-500/25">
          <div className={`flex gap-2 ${isMultiLine ? 'items-end' : 'items-center'}`}>
            {/* File Input (Hidden) */}
            <input
              type="file"
              aria-label="Attach images"
              ref={fileInputRef}
              onChange={handleFileSelect}
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              className="hidden"
            />

            {/* Left: Attach image button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isAtImageLimit}
              aria-label={
                isAtImageLimit
                  ? `Attach image (maximum ${MAX_IMAGES_PER_MESSAGE} per message reached)`
                  : 'Attach image'
              }
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors flex-shrink-0 ${
                isAtImageLimit
                  ? 'text-zinc-300 dark:text-zinc-600 cursor-not-allowed'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer'
              }`}
              title={
                isAtImageLimit
                  ? `Maximum ${MAX_IMAGES_PER_MESSAGE} images per message reached`
                  : `Attach images (up to ${MAX_IMAGES_PER_MESSAGE} per message)`
              }
            >
              <Paperclip aria-hidden="true" className="w-4 h-4" />
            </button>

            {/* Center: Prompt Textarea */}
            <div className="flex-1 min-w-0 py-0.5">
              <textarea
                ref={textareaRef}
                aria-label="Message Syntax"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                dir="auto"
                placeholder={
                  isCompactPlaceholder
                    ? 'Message Syntax...'
                    : 'Message Syntax, ask a question, or analyze code...'
                }
                rows={1}
                className="w-full bg-transparent text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 px-2 sm:px-2.5 py-1.5 text-base sm:text-[14.5px] outline-none resize-none leading-relaxed max-h-[160px] align-middle block"
              />
            </div>

            {/* Right: Stop / Send Button */}
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {isLoading && onStopGenerating ? (
                <button
                  type="button"
                  onClick={onStopGenerating}
                  className="w-9 h-9 rounded-full flex items-center justify-center transition-all bg-zinc-900 hover:bg-zinc-700 text-white shadow-md shadow-black/15 active:scale-95 dark:bg-white dark:text-black dark:hover:bg-zinc-200 cursor-pointer"
                  aria-label="Stop generating"
                  title="Stop generating"
                >
                  <Square aria-hidden="true" className="w-3.5 h-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={!canSend}
                  aria-label="Send message"
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                    canSend
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-600/25 active:scale-95 dark:bg-white dark:text-black dark:hover:bg-zinc-200 scale-100'
                      : 'bg-zinc-100 dark:bg-white/10 text-zinc-400 dark:text-zinc-500 cursor-not-allowed scale-95'
                  }`}
                  title="Send message"
                >
                  <ArrowUp aria-hidden="true" className="w-4 h-4 stroke-[2.5]" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-1.5 sm:mt-2 text-center text-[10.5px] sm:text-[11px] text-zinc-400 dark:text-zinc-500">
        Syntax can make mistakes. Verify important information.
      </div>
    </div>
  );
};
