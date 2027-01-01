// Backups of the library on this computer: written by the browser sending its library
// here, listed, and their folder opened. Only in the app on this computer.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import type { Express } from 'express';
import { IS_LOCAL_APP } from '../appState.ts';
import { backupsFolder, listBackups, writeBackup } from '../libraryBackups.ts';
import { asyncHandler } from '../replies.ts';

async function standing() {
  const files = await listBackups();
  return {
    folder: backupsFolder(),
    count: files.length,
    bytes: files.reduce((sum, file) => sum + file.bytes, 0),
    /** When the newest was made, epoch ms; null when there is none. */
    lastAt: files[0]?.at ?? null,
  };
}

export function backupRoutes(app: Express): void {
  app.get('/api/library-backups', asyncHandler(async (_req, res) => {
    if (!IS_LOCAL_APP) {
      res.status(404).json({ error: 'Backups are kept by the app on your own computer.' });
      return;
    }
    res.json(await standing());
  }));

  // The library as the browser holds it, sent as the text of a backup file. It is
  // written straight to the disk as it arrives, so a large library is never held in memory.
  app.post('/api/library-backups', asyncHandler(async (req, res) => {
    if (!IS_LOCAL_APP) {
      res.status(404).json({ error: 'Backups are kept by the app on your own computer.' });
      return;
    }
    try {
      const written = await writeBackup(req, { evenIfSame: req.query.always === '1' });
      res.json({ ...(await standing()), written: written !== null });
    } catch (error) {
      // Said, never thrown on: a backup that cannot be made must not stop anything else.
      const problem = (error as { name?: unknown } | null)?.name === 'BackupProblem' && error instanceof Error ? error.message : 'The library could not be backed up on this computer.';
      res.status(507).json({ ...(await standing()), error: problem });
    }
  }));

  // Shows the folder in the computer's own file manager.
  app.post('/api/library-backups/open', asyncHandler(async (_req, res) => {
    if (!IS_LOCAL_APP) {
      res.status(404).json({ error: 'Backups are kept by the app on your own computer.' });
      return;
    }
    const folder = backupsFolder();
    const opener =
      process.platform === 'win32'
        ? { cmd: 'explorer', args: [folder] }
        : process.platform === 'darwin'
          ? { cmd: 'open', args: [folder] }
          : { cmd: 'xdg-open', args: [folder] };
    // There to be shown, even before the first backup is made.
    await fs.promises.mkdir(folder, { recursive: true }).catch(() => {});
    if (!process.argv.includes('--no-open')) {execFile(opener.cmd, opener.args, () => {});}
    res.json(await standing());
  }));
}
