import type { PaintingGuide } from '../../types/paintingGuide';
import { generateId } from '../../utils/guideDb';

/** A copy of the guide to edit, or a blank one. */
export function createDraftGuide(initialGuide?: PaintingGuide | null): PaintingGuide {
  if (initialGuide) {
    return {
      ...initialGuide,
      model: { ...initialGuide.model },
      faction: { ...initialGuide.faction },
      metadata: {
        ...initialGuide.metadata,
        brushesAndTools: [...initialGuide.metadata.brushesAndTools],
        techniques: [...initialGuide.metadata.techniques],
      },
      sourceVideo: { ...initialGuide.sourceVideo },
      paints: initialGuide.paints.map((p) => ({ ...p })),
      steps: initialGuide.steps.map((s) => ({
        ...s,
        paintsUsed: [...s.paintsUsed],
      })),
      finishedImages: (initialGuide.finishedImages || []).map((img) => ({
        ...img,
      })),
      tags: [...initialGuide.tags],
    };
  }

  const now = new Date().toISOString();
  return {
    id: generateId('guide'),
    title: '',
    instructor: '',
    sourceVideo: {
      fileName: 'Manual entry',
    },
    model: {
      name: '',
      unitType: 'Infantry',
      scale: '28mm',
      gameSystem: 'Warhammer 40,000',
    },
    faction: {
      name: '',
      subfaction: '',
      colorSchemeSummary: '',
    },
    metadata: {
      difficulty: 'Intermediate',
      estimatedTimeMinutes: undefined,
      primer: '',
      brushesAndTools: [],
      techniques: [],
      basingNotes: '',
      additionalNotes: '',
    },
    paints: [
      {
        id: generateId('paint'),
        name: '',
        brand: 'Citadel',
        range: 'Base',
        finish: 'Matte',
        hexColor: '#1E3F7F',
        areaApplied: '',
      },
    ],
    steps: [
      {
        stepNumber: 1,
        section: 'Basecoat',
        title: '',
        timestamp: '',
        instruction: '',
        paintsUsed: [],
        technique: '',
        thinningRatio: '',
        instructorTip: '',
      },
    ],
    finishedImages: [],
    tags: [],
    createdAt: now,
    updatedAt: now,
  };
}
