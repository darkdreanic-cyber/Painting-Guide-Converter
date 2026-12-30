import type { PaintingGuide } from '../../types/paintingGuide';
import { finishedPhotos } from '../../utils/stepPhotos';

/** The finished model, or the guide's paints when there is no photo yet. Fills its parent. */
export function GuideThumb({ guide, swatches = 8 }: { guide: PaintingGuide; swatches?: number }) {
  const photo = finishedPhotos(guide)[0];
  if (photo) {
    return (
      <img
        src={photo.dataUrl}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className="size-full object-cover"
      />
    );
  }
  const paints = guide.paints.slice(0, swatches);
  return (
    <span className="size-full flex flex-col items-center justify-center gap-2 p-2">
      {paints.length > 0 && (
        <span className="flex flex-wrap items-center justify-center gap-1">
          {paints.map((p) => (
            <span
              key={p.id}
              className="size-4 rounded-xs border border-slate-300"
              style={{ backgroundColor: p.hexColor }}
            />
          ))}
        </span>
      )}
      {swatches > 4 && <span className="text-xs font-medium text-slate-500">No model photo</span>}
    </span>
  );
}
