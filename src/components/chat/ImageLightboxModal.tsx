import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ImageLightboxModalProps {
  imageUrl: string | null;
  onClose: () => void;
}

/**
 * Full-screen overlay viewer for enlarged message image attachments.
 */
export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({ imageUrl, onClose }) => {
  useEffect(() => {
    if (!imageUrl) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [imageUrl, onClose]);

  if (!imageUrl) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Image preview"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div className="relative max-w-4xl max-h-[90dvh]" onClick={(e) => e.stopPropagation()}>
        <img
          src={imageUrl}
          alt="Preview"
          referrerPolicy="no-referrer"
          className="max-w-full max-h-[85dvh] object-contain rounded-xl shadow-2xl"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close preview"
          title="Close (Esc)"
          className="absolute top-3 right-3 p-2 rounded-full bg-black/80 text-white hover:bg-zinc-800 cursor-pointer"
        >
          <X aria-hidden="true" className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
