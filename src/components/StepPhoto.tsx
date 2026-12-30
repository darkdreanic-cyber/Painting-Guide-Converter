import { useFullPhoto } from '../services/drivePhotos';
import type { StepPhoto as StepPhotoPlace } from '../utils/stepPhotos';

/**
 * A background positioned by percentage lines the wanted cell up with the box: 0% shows
 * the first column or row, 100% the last.
 */
const at = (index: number, count: number) => (count > 1 ? (index / (count - 1)) * 100 : 0);

/** One cell of a sheet of step photos, shown as a picture of its own. */
export function StepPhoto({
  photo,
  label,
  className = '',
}: {
  photo: StepPhotoPlace;
  /** What the picture shows, for screen readers. */
  label: string;
  className?: string;
}) {
  // On a device that has only a preview of the sheet, the full sheet comes from Drive.
  const picture = useFullPhoto(photo.image) ?? photo.image.dataUrl;
  return (
    <div
      role="img"
      aria-label={label}
      className={`overflow-hidden rounded-lg bg-slate-950 ${className}`}
      style={{
        aspectRatio: `${photo.cellWidth} / ${photo.cellHeight}`,
        backgroundImage: `url("${picture}")`,
        backgroundSize: `${photo.columns * 100}% ${photo.rows * 100}%`,
        backgroundPosition: `${at(photo.column, photo.columns)}% ${at(photo.row, photo.rows)}%`,
      }}
    />
  );
}
