const button =
  'inline-flex items-center justify-center gap-2 min-h-11 text-sm rounded-lg whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]';

export const primaryButton = `${button} px-5 font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF]`;
export const secondaryButton = `${button} px-4 text-slate-800 bg-white border border-slate-300 hover:bg-slate-50`;
export const quietButton = `${button} px-3 text-slate-600 hover:text-slate-900 hover:bg-slate-100`;
/** A square quiet button holding one icon. */
export const iconButton = `${button} w-11 shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-100`;
export const linkButton = `${button} px-3 text-[#1D4ED8] hover:text-[#1E40AF] hover:bg-blue-50`;
export const textInput =
  'w-full min-h-11 px-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-500 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]';
export const checkbox = 'size-[18px] shrink-0 accent-[#1D4ED8]';
