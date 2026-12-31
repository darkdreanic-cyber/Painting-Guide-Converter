// Shared between the Express server (server.ts) and the browser. Must stay free of
// Node-only and DOM-only APIs.
import type { GoogleApiErrorBody } from '../types/paintingGuide.ts';

export interface GoogleApiErrorDetail {
  reason?: string;
  message?: string;
}

export async function parseGoogleApiError(
  res: Response
): Promise<GoogleApiErrorDetail> {
  try {
    const parsed = (await res.json()) as GoogleApiErrorBody | null;
    return {
      reason:
        parsed?.error?.errors?.[0]?.reason ||
        parsed?.error?.details?.[0]?.reason ||
        parsed?.error?.status,
      message: parsed?.error?.message,
    };
  } catch {
    return {};
  }
}

/** Explains a 403 from a Drive video download, and what the user can do about it. */
export function describeDriveVideoRefusal({
  reason,
  message,
}: GoogleApiErrorDetail): string {
  switch (reason) {
    case 'appNotAuthorizedToFile':
      return 'Google Drive has not given access to this video yet. Use "Add single files" under Google Drive in Add Videos to choose it.';
    case 'insufficientPermissions':
    case 'ACCESS_TOKEN_SCOPE_INSUFFICIENT':
      return 'Google Drive file access was not checked on the Google sign-in screen. Sign in again and check the box to allow access to specific files you use with this app.';
    default:
      return `Google Drive refused access to this video (${reason || '403'}). ${message || 'Use "Add single files" under Google Drive in Add Videos to choose it.'}`;
  }
}
