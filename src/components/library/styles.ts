/** Controls in the guide library: 44px targets for a tablet at the bench. */
const control =
  'inline-flex items-center justify-center gap-2 min-h-11 text-sm rounded-md whitespace-nowrap press disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link';

export const primaryButton = `${control} btn-block px-5 font-semibold text-on-accent bg-accent hover:bg-accent-strong`;
export const secondaryButton = `${control} px-4 font-medium text-slate-800 bg-surface border border-slate-300 hover:bg-slate-50`;
export const quietButton = `${control} px-3 font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100`;
/** A square quiet button holding one icon. */
export const iconButton = `${control} w-11 shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-100`;
export const field =
  'w-full min-h-11 px-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-500 bg-surface border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-link/20 focus:border-link';
export const fieldLabel = 'block text-xs font-medium text-slate-600 mb-1';
export const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link';
