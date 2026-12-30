/** Whether a guide failed for want of a Gemini key, which no amount of retrying will fix. */
export function isMissingKeyError(error: string | undefined): boolean {
  return /gemini(_api)?[ _]key|GEMINI_API_KEY|add your gemini/i.test(error ?? '');
}
