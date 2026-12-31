import type { CSSProperties } from 'react';
import { AlertCircle } from 'lucide-react';
import { PaintSwatch } from './PaintSwatch';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
  /** Offered by the local app only: use it for local videos without a Google account. */
  onContinueWithoutSignIn?: () => void;
}

/** A handful of well-known paints, laid out where a model would stand. Decoration only. */
const DABS: Array<{ hex: string; size: 'md' | 'lg' | 'xl' }> = [
  { hex: '#0d407f', size: 'lg' },
  { hex: '#c39e5a', size: 'md' },
  { hex: '#9a1115', size: 'xl' },
  { hex: '#dbd1b2', size: 'lg' },
  { hex: '#3f7a3a', size: 'md' },
  { hex: '#4272b8', size: 'lg' },
  { hex: '#231f20', size: 'lg' },
  { hex: '#f36d2d', size: 'md' },
  { hex: '#888d8f', size: 'lg' },
  { hex: '#471f5f', size: 'md' },
  { hex: '#3fb9a8', size: 'lg' },
  { hex: '#fdb825', size: 'md' },
];

export function SignedOutLanding({
  onSignIn,
  isSigningIn,
  notice,
  onContinueWithoutSignIn,
}: SignedOutLandingProps) {

  return (
    <div className="min-h-dvh text-slate-900 flex flex-col">
      <header className="on-plinth head-rule bg-surface">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center">
          <span className="font-display text-2xl font-semibold text-brass-pale">Brushwork Codex</span>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="w-full max-w-6xl mx-auto px-6 py-6 xl:py-14 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] lg:gap-10 lg:items-center xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
          <div className="rise illuminated stand rounded-md bg-surface p-7 sm:p-9 xl:p-12">
            <h1 className="text-[2rem] sm:text-4xl xl:text-5xl font-bold leading-[1.08] tracking-tight text-slate-900 text-balance">
              Turn your painting videos into guides you can paint from
            </h1>
            <p className="mt-4 max-w-[58ch] text-base xl:text-lg leading-relaxed text-slate-700">
              Each tutorial video becomes a guide with the instructor&apos;s steps, the paints and
              their colours, and stills of the finished model. Find any guide by model, faction,
              paint or colour, and follow it one step at a time at the bench.
            </p>

            <div className="mt-7 flex flex-col items-start gap-4">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon" aria-hidden="true">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        className="w-5 h-5 block"
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {isSigningIn
                        ? 'Signing in with Google...'
                        : 'Sign in with Google'}
                    </span>
                  </div>
                </button>

              {onContinueWithoutSignIn && (
                <div>
                  <button
                    type="button"
                    onClick={onContinueWithoutSignIn}
                    className="inline-flex items-center min-h-11 px-4 text-sm font-medium text-slate-800 bg-surface border border-slate-300 rounded-md hover:bg-slate-50 press"
                  >
                    Continue without signing in
                  </button>
                  <p className="mt-2 text-[13px] text-slate-600 max-w-md leading-relaxed">
                    For videos on this computer. Guides are saved in this browser only; sign in
                    later to use Google Drive and cloud sync.
                  </p>
                </div>
              )}

              <p className="text-[13px] text-slate-600 max-w-md leading-relaxed">
                Signing in keeps your guides in your own Google account, so they follow you
                between devices, and lets you add videos from a Google Drive folder.
              </p>

              {notice && (
                <div
                  role="alert"
                  className="w-full max-w-md flex items-start gap-2.5 p-3.5 rounded-md bg-red-50 text-sm text-red-800"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" aria-hidden="true" />
                  <span>{notice}</span>
                </div>
              )}
            </div>
          </div>

          {/* A spread of paints on the app's own plinth. */}
          <div className="flex flex-col max-lg:mx-auto max-lg:w-full max-lg:max-w-md">
            <div
              className="paint-tray plate-frame mx-6 mb-3 flex aspect-4/3 flex-wrap content-center items-end justify-center gap-2.5 px-4 py-3"
              aria-hidden="true"
            >
              {DABS.map((dab, i) => (
                // Set down one after another, as paints are laid out before a session.
                <PaintSwatch
                  key={dab.hex}
                  hex={dab.hex}
                  size={dab.size}
                  className="drop shadow-[0_4px_10px_rgb(0_0_0/0.3)]"
                  style={{ '--i': i } as CSSProperties}
                />
              ))}
            </div>
            <div className="rise stand rounded-md bg-surface px-4 pt-4 pb-5">
              <div className="nameplate rounded-xs px-3 py-2.5 text-center">
                <p className="font-display text-3xl font-semibold leading-[1.05] text-accent">Brushwork Codex</p>
                <p className="mt-0.5 text-xs uppercase tracking-[0.08em]">From your own videos</p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
