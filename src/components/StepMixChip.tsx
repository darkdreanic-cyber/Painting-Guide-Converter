import type { GuideStep } from '../types/paintingGuide';
import type { GuidePaint } from '../paints/look';
import { mixOf } from '../paints/mix';

interface StepMixChipProps {
  step: Pick<GuideStep, 'paintsUsed' | 'instruction' | 'thinningRatio' | 'title'>;
  paints: Array<GuidePaint>;
  /** As an item of the workbench's list of paints, the size of its swatches. */
  large?: boolean;
}

/** Beside a step's paints, when the step mixes them: roughly the colour that comes off the palette. */
export function StepMixChip({ step, paints, large = false }: StepMixChipProps) {
  const mix = mixOf(step, paints);
  if (!mix) {return null;}
  const label = `The mix, ${mix.ratio}`;
  const title = `Roughly ${mix.paints.map((paint) => paint.name).join(' and ')} mixed in ${mix.ratio}`;
  if (large) {
    return (
      <li className="flex items-center gap-4" title={title}>
        <span aria-hidden="true" className="swatch swatch-xl" style={{ background: mix.hex }} />
        <span className="text-xl font-semibold leading-tight text-slate-900">
          {label}
          <span className="mt-0.5 block text-sm font-normal text-slate-600">about this colour</span>
        </span>
      </li>
    );
  }
  return (
    <span className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-700" title={title}>
      <span className="dab size-7" style={{ background: mix.hex }} aria-hidden="true" />
      {label}
    </span>
  );
}
