import React, { useEffect, useMemo, useState } from 'react';
import { ImageOff, ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import { MAX_LISTING_IMAGES } from '../config/marketplace';
import { validateSingleUploadFile } from '../lib/imageUpload';
import { validateImageFiles } from '../lib/listingValidation';
import type { ListingPhotoSlot } from '../services/listingsService';

interface ImageUploaderProps {
  slots: ListingPhotoSlot[];
  onAddFiles: (files: File[]) => void;
  onReplaceSlot: (slotId: string, file: File) => void;
  onRemoveSlot: (slotId: string) => void;
  error?: string;
  onError: (msg: string) => void;
  disabled?: boolean;
}

export function ImageUploader({
  slots,
  onAddFiles,
  onReplaceSlot,
  onRemoveSlot,
  error,
  onError,
  disabled = false,
}: ImageUploaderProps) {
  const totalCount = slots.length;
  const [failedExistingIds, setFailedExistingIds] = useState<Record<string, boolean>>({});

  const filePreviews = useMemo(() => {
    const map = new Map<string, string>();
    for (const slot of slots) {
      if (slot.kind === 'file') {
        map.set(slot.id, URL.createObjectURL(slot.file));
      }
    }
    return map;
  }, [slots]);

  useEffect(() => {
    return () => {
      for (const previewUrl of filePreviews.values()) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [filePreviews]);

  const handleAddChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0 || disabled) return;

    const validationError = validateImageFiles(selected, totalCount);
    if (validationError) {
      onError(validationError);
      return;
    }

    onError('');
    onAddFiles(selected);
  };

  const handleReplaceChange = (slotId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || disabled) return;

    const validationError = validateSingleUploadFile(file);
    if (validationError) {
      onError(validationError);
      return;
    }

    onError('');
    setFailedExistingIds((prev) => {
      if (!prev[slotId]) return prev;
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    onReplaceSlot(slotId, file);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label htmlFor="listing-images-input" className="block text-sm font-medium text-zinc-900">
          Photos ({totalCount}/{MAX_LISTING_IMAGES})
        </label>
        <span className="text-xs text-zinc-500">
          1 to 5 images · JPEG, PNG, WebP · max 5 MB each · Replace or remove any photo
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
        {slots.map((slot, idx) => {
          const previewSrc =
            slot.kind === 'existing' ? slot.url : filePreviews.get(slot.id) ?? '';
          const hasBrokenPreview = slot.kind === 'existing' && Boolean(failedExistingIds[slot.id]);
          const replaceInputId = `replace-photo-${slot.id}`;

          return (
            <div
              key={slot.id}
              className="group relative aspect-[4/3] rounded-lg overflow-hidden border border-stone-200 bg-stone-100"
            >
              {hasBrokenPreview ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center bg-amber-50 text-amber-950 gap-1">
                  <ImageOff className="w-5 h-5 text-amber-800" aria-hidden="true" />
                  <span className="text-[11px] font-medium leading-tight">
                    Image unavailable — replace below
                  </span>
                </div>
              ) : (
                <img
                  src={previewSrc}
                  alt={slot.kind === 'existing' ? `Listing photo ${idx + 1}` : `Selected upload ${idx + 1}`}
                  referrerPolicy={slot.kind === 'existing' ? 'no-referrer' : undefined}
                  onError={() => {
                    if (slot.kind === 'existing') {
                      setFailedExistingIds((prev) => ({ ...prev, [slot.id]: true }));
                    }
                  }}
                  className="w-full h-full object-cover"
                />
              )}

              {idx === 0 && (
                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-zinc-950/80 text-[10px] font-medium text-white">
                  Cover
                </span>
              )}

              <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1">
                <label
                  htmlFor={replaceInputId}
                  aria-label={`Replace photo ${idx + 1}`}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/95 text-zinc-900 border border-stone-300 text-[11px] font-medium shadow-xs transition-colors ${
                    disabled ? 'opacity-50 cursor-not-allowed' : 'hover:bg-stone-100 cursor-pointer'
                  }`}
                >
                  <RefreshCw className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Replace</span>
                  <input
                    id={replaceInputId}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={disabled}
                    onChange={(e) => handleReplaceChange(slot.id, e)}
                    className="sr-only"
                  />
                </label>

                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onRemoveSlot(slot.id)}
                  aria-label={`Remove photo ${idx + 1}`}
                  className="w-7 h-7 rounded-md bg-zinc-900/85 text-white flex items-center justify-center hover:bg-zinc-950 disabled:opacity-50 transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}

        {totalCount < MAX_LISTING_IMAGES && (
          <label
            htmlFor="listing-images-input"
            className={`aspect-[4/3] rounded-lg border border-dashed border-stone-300 bg-stone-50 flex flex-col items-center justify-center gap-1.5 transition-colors text-zinc-600 p-2 text-center ${
              disabled ? 'opacity-50 cursor-not-allowed' : 'hover:bg-stone-100 cursor-pointer'
            }`}
          >
            <ImagePlus className="w-5 h-5 text-emerald-900" aria-hidden="true" />
            <span className="text-xs font-medium">Add Photo</span>
            <input
              id="listing-images-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={disabled}
              onChange={handleAddChange}
              className="sr-only"
            />
          </label>
        )}
      </div>

      {error && (
        <p className="text-xs text-red-700 font-medium" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
