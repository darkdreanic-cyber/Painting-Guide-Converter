import type { Dispatch, SetStateAction } from 'react';
import type { PaintingGuide } from '../../types/paintingGuide';

export interface GuideSectionProps {
  draft: PaintingGuide;
  setDraft: Dispatch<SetStateAction<PaintingGuide>>;
  /** Validation messages by field, from validateGuide. */
  errors: Record<string, string>;
}
