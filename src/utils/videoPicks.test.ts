import test from 'node:test';
import assert from 'node:assert/strict';
import type { DriveFileItem, ExtractionJob, PaintingGuide } from '../types/paintingGuide';
import { enterStage, jobsForDisplay, plannedStages } from './extractionQueue';
import {
  addPdfFiles,
  addVideoFiles,
  countWithGuides,
  folderWithinRoot,
  newestGuideByVideo,
  searchVideos,
  videosInTab,
  videoTitle,
} from './videoPicks';

const video = (id: string, name: string, folderPath?: string): DriveFileItem => ({
  id,
  name,
  folderPath,
  mimeType: 'video/mp4',
});
const guide = (id: string, sourceVideo: PaintingGuide['sourceVideo']) =>
  ({ id, sourceVideo }) as PaintingGuide;

const hasGuide = (v: DriveFileItem) => v.id === '2';
const job = (id: string, status: ExtractionJob['status']): ExtractionJob => ({
  id,
  status,
  fileName: id,
  message: '',
});

test('video titles drop the file extension only', () => {
  assert.equal(videoTitle('Painting eyes v1.2.mp4'), 'Painting eyes v1.2');
  assert.equal(videoTitle('Mr. Lee on gold'), 'Mr. Lee on gold');
  assert.equal(videoTitle('.mp4'), '.mp4');
});

test('folders are shown relative to the chosen folder', () => {
  assert.equal(folderWithinRoot('Tutorials / Gold', 'Tutorials'), 'Gold');
  assert.equal(folderWithinRoot('Tutorials', 'Tutorials'), '');
  assert.equal(folderWithinRoot('Tutorials two / Gold', 'Tutorials'), 'Tutorials two / Gold');
  assert.equal(folderWithinRoot('Picked individually', undefined), 'Picked individually');
});

test('a video remade into a second guide points at the newest one', () => {
  const guides = [
    guide('new', { fileName: 'a.mp4', driveFileId: 'v1' }),
    guide('old', { fileName: 'a.mp4', driveFileId: 'v1' }),
  ];
  assert.equal(newestGuideByVideo(guides).get('v1')?.id, 'new');
});

test('search matches every word across the name and folder', () => {
  const videos = [video('1', 'NMM gold.mp4', 'Techniques'), video('2', 'Snow.mp4', 'Bases')];
  assert.deepEqual(searchVideos(videos, 'techniques gold').map((v) => v.id), ['1']);
  assert.equal(searchVideos(videos, '  ').length, 2);
});

test('tabs split videos by whether they have a guide', () => {
  const videos = [video('1', 'a.mp4'), video('2', 'b.mp4')];
  assert.deepEqual(videosInTab(videos, 'todo', hasGuide).map((v) => v.id), ['1']);
  assert.deepEqual(videosInTab(videos, 'done', hasGuide).map((v) => v.id), ['2']);
  assert.equal(videosInTab(videos, 'all', hasGuide).length, 2);
});

test('counts picked Drive videos and files that already have guides', () => {
  const file = new File(['12345'], 'Local.mp4');
  const guides = [
    guide('g1', { fileName: 'a.mp4', driveFileId: 'v1' }),
    guide('g2', { fileName: 'local.mp4', sizeBytes: 5 }),
  ];
  assert.equal(countWithGuides([video('v1', 'a.mp4'), video('v2', 'b.mp4')], [file], guides), 2);
});

test('adding files keeps videos only, each once', () => {
  const gold = new File(['x'], 'gold.mkv');
  const picked = addVideoFiles([], [gold, new File(['x'], 'notes.txt')]);
  assert.deepEqual(picked.map((f) => f.name), ['gold.mkv']);
  assert.equal(addVideoFiles(picked, [new File(['x'], 'gold.mkv')]).length, 1);
});

test('the queue lists running and failed videos first, otherwise in order', () => {
  assert.deepEqual(
    jobsForDisplay([job('a', 'completed'), job('b', 'error'), job('c', 'analyzing'), job('d', 'queued'), job('e', 'queued')]).map((j) => j.id),
    ['c', 'b', 'd', 'e', 'a']
  );
});

const file = (name: string, type: string, size = 1) =>
  ({ name, type, size, webkitRelativePath: '' }) as File;

test('PDFs and videos chosen together are sorted apart', () => {
  const chosen = [
    file('Ork schemes.pdf', 'application/pdf'),
    file('SCAN.PDF', ''),
    file('armor.mp4', 'video/mp4'),
    file('notes.txt', 'text/plain'),
  ];
  assert.deepEqual(addPdfFiles([], chosen).map((f) => f.name), ['Ork schemes.pdf', 'SCAN.PDF']);
  assert.deepEqual(addVideoFiles([], chosen).map((f) => f.name), ['armor.mp4']);
  assert.equal(addPdfFiles(addPdfFiles([], chosen), chosen).length, 2, 'choosing the same PDF again adds nothing');
});

test('PDF jobs plan their own stages', () => {
  assert.deepEqual(plannedStages({ fromDrive: false, onServer: true, kind: 'pdf' }), [
    'fetch', 'upload', 'process', 'extract', 'photos',
  ]);
  assert.deepEqual(plannedStages({ fromDrive: false, onServer: false, kind: 'pdf' }), [
    'upload', 'process', 'extract', 'photos',
  ]);
  // A small PDF goes inline: the upload stages are passed over, and the bar keeps its shape.
  const planned = { stages: plannedStages({ fromDrive: false, onServer: true, kind: 'pdf' }), stage: 'fetch' as const };
  assert.deepEqual(enterStage(planned, 'extract'), { stage: 'extract', stages: planned.stages });
  assert.ok(plannedStages({ fromDrive: false, onServer: true }).includes('compress'), 'videos are unchanged');
});
