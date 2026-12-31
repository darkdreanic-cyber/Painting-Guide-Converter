import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadDriveFile, DriveAuthError, listVideosRecursivelyInFolder } from './driveApi';

const FOLDER = 'application/vnd.google-apps.folder';

/** A tiny Drive: a root folder holding a video, a PDF, a spreadsheet and a subfolder with one PDF. */
const DRIVE: Record<string, Array<{ id: string; name: string; mimeType: string }>> = {
  root: [
    { id: 'sub', name: 'Orks', mimeType: FOLDER },
    { id: 'v1', name: 'armor.mp4', mimeType: 'video/mp4' },
    { id: 'p1', name: 'Marine schemes.pdf', mimeType: 'application/pdf' },
    { id: 'x1', name: 'budget.xlsx', mimeType: 'application/vnd.ms-excel' },
  ],
  sub: [{ id: 'p2', name: 'Ork schemes.pdf', mimeType: 'application/pdf' }],
};

function stubFetch(handler: (url: URL) => Response) {
  const real = globalThis.fetch;
  const seen: Array<URL> = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    seen.push(url);
    return handler(url);
  }) as typeof fetch;
  return { seen, restore: () => { globalThis.fetch = real; } };
}

test('a Drive folder scan finds PDFs as well as videos, in every folder', async () => {
  const stub = stubFetch((url) => {
    const parent = /'([^']+)' in parents/.exec(url.searchParams.get('q') ?? '')?.[1] ?? '';
    return Response.json({ files: DRIVE[parent] ?? [] });
  });
  try {
    const result = await listVideosRecursivelyInFolder('token', 'root', 'Painting');
    assert.deepEqual(
      result.videos.map((v) => [v.name, v.folderPath]),
      [
        ['armor.mp4', 'Painting'],
        ['Marine schemes.pdf', 'Painting'],
        ['Ork schemes.pdf', 'Painting / Orks'],
      ]
    );
    assert.equal(result.foldersScanned, 2);
    assert.match(stub.seen[0].searchParams.get('q') ?? '', /mimeType = 'application\/pdf'/);
  } finally {
    stub.restore();
  }
});

test('a Drive file download reports what went wrong', async () => {
  const cases: Array<[Response, RegExp | typeof DriveAuthError]> = [
    [new Response('x', { status: 401 }), DriveAuthError],
    [new Response('x', { status: 500 }), /Could not download PDF from Google Drive \(500\)/],
    [new Response('', { status: 200 }), /PDF in Google Drive is empty/],
  ];
  for (const [response, expected] of cases) {
    const stub = stubFetch(() => response);
    try {
      await assert.rejects(downloadDriveFile('token', 'p1', 'PDF'), expected);
    } finally {
      stub.restore();
    }
  }

  const stub = stubFetch(() => new Response('%PDF-1.7', { status: 200 }));
  try {
    const blob = await downloadDriveFile('token', 'p 1', 'PDF');
    assert.equal(await blob.text(), '%PDF-1.7');
    assert.equal(stub.seen[0].pathname, '/drive/v3/files/p%201');
    assert.equal(stub.seen[0].searchParams.get('alt'), 'media');
  } finally {
    stub.restore();
  }
});
