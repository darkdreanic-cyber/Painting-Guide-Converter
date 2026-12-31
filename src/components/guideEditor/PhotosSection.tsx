import { useRef, useState } from 'react';
import {
  ArrowUp,
  FolderOpen,
  ImagePlus,
} from 'lucide-react';
import type {
  FinishedModelImage,
} from '../../types/paintingGuide';
import {
  generateId,
} from '../../utils/guideDb';
import {
  compressBlobToDataUrl,
  compressImageFileToDataUrl,
} from '../../utils/imageUtils';
import {
  downloadDriveImageAsBlob,
} from '../../services/driveApi';
import {
  pickDriveImages,
} from '../../services/googlePicker';
import { IMAGE_ANGLES } from './constants';
import type { EditorSectionProps } from './types';

/** Editor section: finished-model photos (upload, pick from Drive, reorder). */
export function PhotosSection({ draft, setDraft, errors, accessToken }: EditorSectionProps & { accessToken?: string | null; }) {
  const [imageError, setImageError] = useState<string | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const photoUploadRef = useRef<HTMLInputElement | null>(null);

  const handleUploadPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) {return;}

    setIsProcessingImage(true);
    setImageError(null);
    try {
      const added: Array<FinishedModelImage> = [];
      for (const file of files) {
        const dataUrl = await compressImageFileToDataUrl(file, 960, 0.84);
        added.push({
          id: generateId('img'),
          dataUrl,
          caption: file.name.replace(/\.[^.]+$/, '').replaceAll(/[-_]+/g, ' '),
          angle: 'Front',
          source: 'uploaded',
        });
      }
      setDraft((prev) => ({
        ...prev,
        finishedImages: [...prev.finishedImages, ...added],
      }));
    } catch (error) {
      setImageError(
        error instanceof Error ? error.message : 'Failed to process selected image.'
      );
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handlePickDrivePhotos = async () => {
    if (!accessToken) {return;}
    setIsProcessingImage(true);
    setImageError(null);
    try {
      const picked = await pickDriveImages(accessToken);
      if (picked.length === 0) {return;}

      const added: Array<FinishedModelImage> = [];
      for (const file of picked) {
        const blob = await downloadDriveImageAsBlob(accessToken, file.id);
        const dataUrl = await compressBlobToDataUrl(blob, 960, 0.84);
        added.push({
          id: generateId('img'),
          dataUrl,
          caption: file.name.replace(/\.[^.]+$/, '').replaceAll(/[-_]+/g, ' '),
          angle: 'Showcase',
          source: 'drive',
          driveFileId: file.id,
        });
      }
      setDraft((prev) => ({
        ...prev,
        finishedImages: [...prev.finishedImages, ...added],
      }));
    } catch (error) {
      setImageError(
        error instanceof Error
          ? error.message
          : 'Could not import selected photo from Google Drive.'
      );
    } finally {
      setIsProcessingImage(false);
    }
  };

  const updateFinishedImage = (
    idx: number,
    patch: Partial<FinishedModelImage>
  ) => {
    setDraft((prev) => ({
      ...prev,
      finishedImages: prev.finishedImages.map((img, i) =>
        i === idx ? { ...img, ...patch } : img
      ),
    }));
  };

  const promoteImageToPrimary = (idx: number) => {
    if (idx <= 0) {return;}
    setDraft((prev) => {
      const list = [...prev.finishedImages];
      const [picked] = list.splice(idx, 1);
      list.unshift(picked);
      return { ...prev, finishedImages: list };
    });
  };

  const removeFinishedImage = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      finishedImages: prev.finishedImages.filter((_, i) => i !== idx),
    }));
  };
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
        <h3 className="text-sm font-semibold text-slate-900">
          04. Finished Model Photos
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={photoUploadRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleUploadPhotos}
            className="hidden"
            aria-label="Upload finished model photos from computer"
          />
          <button
            type="button"
            disabled={isProcessingImage}
            onClick={() => photoUploadRef.current?.click()}
            className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-semibold text-link bg-blue-50 hover:bg-blue-100 rounded-md press whitespace-nowrap disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            {isProcessingImage ? 'Processing...' : 'Upload Photos'}
          </button>
          {accessToken && (
            <button
              type="button"
              disabled={isProcessingImage}
              onClick={handlePickDrivePhotos}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-surface border border-slate-300 hover:bg-slate-50 rounded-md press whitespace-nowrap disabled:opacity-50"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Pick from Drive
            </button>
          )}
        </div>
      </div>

      {imageError && (
        <p className="text-xs text-red-600">{imageError}</p>
      )}

      {draft.finishedImages.length === 0 ? (
        <p className="text-xs text-slate-500">
          No finished model images attached yet. Videos analysed from
          Google Drive automatically capture finished showcase frames, and
          you can upload photos here at any time.
        </p>
      ) : (
        <div className="space-y-3">
          {draft.finishedImages.map((img, idx) => (
            <div
              key={img.id}
              className="p-3 rounded-md border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row gap-3 items-start"
            >
              <div className="w-full sm:w-28 h-24 rounded overflow-hidden border border-slate-200 bg-slate-950 shrink-0">
                <img
                  src={img.dataUrl}
                  alt={img.caption}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 w-full space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-8">
                    <label
                      htmlFor={`img-caption-${idx}`}
                      className="block text-[11px] font-medium text-slate-600 mb-0.5"
                    >
                      Caption
                    </label>
                    <input
                      id={`img-caption-${idx}`}
                      type="text"
                      value={img.caption}
                      onChange={(e) =>
                        updateFinishedImage(idx, {
                          caption: e.target.value,
                        })
                      }
                      placeholder="e.g. Finished front armour and shoulder heraldry"
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 bg-surface"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label
                      htmlFor={`img-angle-${idx}`}
                      className="block text-[11px] font-medium text-slate-600 mb-0.5"
                    >
                      Angle
                    </label>
                    <select
                      id={`img-angle-${idx}`}
                      value={
                        IMAGE_ANGLES.includes(img.angle || '')
                          ? img.angle
                          : 'Showcase'
                      }
                      onChange={(e) =>
                        updateFinishedImage(idx, {
                          angle: e.target.value,
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs rounded-md border border-slate-300 bg-surface"
                    >
                      {IMAGE_ANGLES.map((ang) => (
                        <option key={ang} value={ang}>
                          {ang}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>
                    {idx === 0
                      ? 'Primary library thumbnail'
                      : `Photo ${idx + 1}`}
                    {img.timestamp ? ` · Video ${img.timestamp}` : ''}
                  </span>
                  <div className="flex items-center gap-2">
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => promoteImageToPrimary(idx)}
                        className="inline-flex items-center gap-1 text-link hover:underline"
                      >
                        <ArrowUp className="w-3 h-3" />
                        Set Primary
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeFinishedImage(idx)}
                      aria-label={`Remove finished model photo ${idx + 1}`}
                      className="text-red-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
