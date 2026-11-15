import React from 'react';
import { X } from 'lucide-react';

interface ImageLightboxModalProps {
  imageUrl: string | null;
  onClose: () => void;
}

/**
 * Full-screen overlay viewer for enlarged message image attachments.
 */
export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({ imageUrl, onClose }) => {
  if (!imageUrl) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div className="relative max-w-4xl max-h-[90vh]">
        <img
          src={imageUrl}
          alt="Preview"
          className="max-w-full max-h-[85vh] object-contain rounded-xl shadow-2xl"
        />
        <button
          onClick={onClose}
          className="absolute top-3 right-3 p-2 rounded-full bg-black/80 text-white hover:bg-zinc-800"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
