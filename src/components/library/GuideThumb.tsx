import type { PaintingGuide } from '../../types/paintingGuide';
import { lookOf } from '../../paints/look';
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
  if (paints.length === 0) {
    return (
      <span className="size-full flex items-center justify-center p-2 text-xs font-medium text-slate-500">
        {swatches > 4 ? 'No model photo' : ''}
      </span>
    );
  }
  // No photo yet: the scheme's own paints stand in for the model, as dabs on the backdrop.
  return (
    <span
      className={`size-full flex flex-wrap content-center justify-center bg-page ${
        swatches > 4 ? 'gap-1.5 p-3' : 'gap-0.5 p-1'
      }`}
      title="No model photo yet: these are the guide's paints"
    >
      {paints.map((p) => (
        <span
          key={p.id}
          className={`dab ${swatches > 4 ? 'size-9' : 'size-3.5 border'}`}
          style={{ background: lookOf(p).fill }}
        />
      ))}
    </span>
  );
}
