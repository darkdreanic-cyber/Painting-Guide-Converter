import type { Dispatch, SetStateAction } from 'react';
import type { PaintingGuide } from '../../types/paintingGuide';

/** What every section of the guide editor needs: the draft being edited and its validation errors. */
export interface EditorSectionProps {
  draft: PaintingGuide;
  setDraft: Dispatch<SetStateAction<PaintingGuide>>;
  errors: Record<string, string>;
}
