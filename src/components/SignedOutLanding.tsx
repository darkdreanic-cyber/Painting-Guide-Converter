import { useState } from 'react';
import { Palette, Video, Database, AlertCircle } from 'lucide-react';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
  /** Offered by the local app only: use it for local videos without a Google account. */
  onContinueWithoutSignIn?: () => void;
}

// BASE_URL keeps this working when the app is served from a sub-path (GitHub Pages).
const STUDIO_HERO_IMAGE = `${import.meta.env.BASE_URL}src/assets/images/workbench_painting_studio_1798582205059.jpg`;

export function SignedOutLanding({
  onSignIn,
  isSigningIn,
  notice,
  onContinueWithoutSignIn,
}: SignedOutLandingProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Brushwork Codex
          </span>
          <div className="hidden md:flex items-center gap-6 text-sm text-slate-600">
            <span className="whitespace-nowrap shrink-0">Google Drive Videos</span>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <span className="whitespace-nowrap shrink-0">Instructor Steps</span>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <span className="whitespace-nowrap shrink-0">Paint Colour Index</span>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            disabled={isSigningIn}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] disabled:opacity-60"
          >
            {isSigningIn ? 'Connecting...' : 'Sign in'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="w-full max-w-7xl mx-auto px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-slate-500 mb-3">
                Google Drive Workspace · Miniature Painting Archive
              </p>

              <h1
                className="text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.1] max-w-xl"
                style={{ textWrap: 'balance' }}
              >
                Turn your painting videos into a searchable recipe library
              </h1>

              <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-xl">
                Connect Google Drive to browse your miniature painting tutorials,
                extract each instructor&apos;s step-by-step workflow and paint
                colours, and search every guide by model, faction, brand, or
                pigment.
              </p>

              <div className="mt-8 flex flex-col items-start gap-4">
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
                      className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                    >
                      Continue without signing in
                    </button>
                    <p className="mt-1.5 text-xs text-slate-500 max-w-md leading-relaxed">
                      For videos on this computer. Guides are saved in this
                      browser only; sign in later to use Google Drive and
                      cloud sync.
                    </p>
                  </div>
                )}

                <p className="text-xs text-slate-500 max-w-md leading-relaxed">
                  Choose one root painting folder in Google Drive to scan all
                  subfolders and tutorial videos inside it, while syncing your
                  extracted guides to your cloud library.
                </p>

                {notice && (
                  <div
                    role="alert"
                    className="w-full max-w-md flex items-start gap-2.5 p-3.5 rounded-md border border-red-200 bg-red-50 text-sm text-red-800"
                  >
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
                    <span>{notice}</span>
                  </div>
                )}
              </div>

              <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-6">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Video className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
                    <span>Drive Video Scan</span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                    Browse folders in Google Drive and queue single or multiple
                    tutorials for structured extraction.
                  </p>
                </div>
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Palette className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
                    <span>Full Paint Ledger</span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                    Captures paint names, brands, finishes, pigment hex swatches,
                    thinning ratios, and brushes.
                  </p>
                </div>
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Database className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
                    <span>Indexed Search</span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                    Query your saved guides by miniature model, faction,
                    instructor, paint colour, or colour family.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="relative w-full min-h-[340px] lg:min-h-[520px] rounded-xl overflow-hidden border border-slate-200 bg-slate-900">
                {!imageError ? (
                  <img
                    src={STUDIO_HERO_IMAGE}
                    alt="Miniature painting studio workbench with primed and painted tabletop figures on cork handles, sable brushes, and a ceramic mixing palette"
                    referrerPolicy="no-referrer"
                    onError={() => setImageError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-800 to-slate-950 text-slate-200">
                    <Palette className="w-10 h-10 mb-3 text-slate-400" />
                    <p className="font-semibold text-base">Brushwork Codex Studio</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Miniature painting recipes, steps, and colour indexes
                    </p>
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/75 to-transparent pt-14 p-6">
                  <p className="text-xs font-mono text-slate-200">
                    Model · Faction · Paint Swatches · Instructor Steps
                  </p>
                  <p className="text-sm font-medium text-white mt-1">
                    Every recipe structured from your own video library and stored
                    under your control.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
