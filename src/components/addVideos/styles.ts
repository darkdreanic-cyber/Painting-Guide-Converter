const button =
  'inline-flex items-center justify-center gap-2 min-h-11 text-sm rounded-md whitespace-nowrap press disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link';

export const primaryButton = `${button} btn-block px-5 font-semibold text-on-accent bg-accent hover:bg-accent-strong`;
/** The filled action where the surface is already black: a brass plate with dark lettering. */
export const brassButton = `${button} brass-plate btn-brass px-5 font-semibold bg-brass`;
export const secondaryButton = `${button} px-4 text-slate-800 bg-surface border border-slate-300 hover:bg-slate-50`;
export const quietButton = `${button} px-3 text-slate-600 hover:text-slate-900 hover:bg-slate-100`;
/** A square quiet button holding one icon. */
export const iconButton = `${button} w-11 shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-100`;
export const linkButton = `${button} px-3 text-link hover:text-link-strong hover:bg-blue-50`;
export const textInput =
  'w-full min-h-11 px-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-500 bg-surface border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-link/45 focus:border-link';
export const checkbox = 'size-[18px] shrink-0 accent-link';
