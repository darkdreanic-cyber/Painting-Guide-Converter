// bun run screens: starts the app on this computer with stand-ins for Gemini and for the
// local model, and leaves it running, so that screens which need a real video, a local
// model or the share over the network can be opened and looked at by hand. Nothing here
// calls Google or needs a key. The stand-ins are the ones the browser tests use.
//
//   bun run build && bun run screens
//
// Then follow what it prints. Ctrl+C stops everything.
import fs from 'node:fs';
import path from 'node:path';
import makeTestVideos, { FIXTURES, SMALL_VIDEO } from '../e2e/globalSetup.ts';
import { fakeGeminiServer, fakeOllama, startLocalApp } from '../e2e/support.ts';

const base = Number(process.env.SCREENS_PORT) || 4600;
const ports = { site: base, app: base + 1, gemini: base + 2, ollama: base + 3 };

makeTestVideos();
// Something for "Read my paints from a photo" to be given: any picture will do, the stand-in reads the same labels off it.
const shelfPhoto = path.join(FIXTURES, 'shelf.png');
if (!fs.existsSync(shelfPhoto)) {
  // A one-pixel PNG.
  fs.writeFileSync(shelfPhoto, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
}

const gemini = await fakeGeminiServer(ports.gemini);
const ollama = await fakeOllama(ports.ollama);
const app = await startLocalApp(ports, { ollama: true });

console.log(`
The app is running, with stand-ins for Gemini and the local model:

  ${app.url}

Choose "Continue without signing in". Then, for the three screens:

1. The frame picker
   Add Videos, "Videos on this device", choose this file and press Make:
     ${SMALL_VIDEO}
   When it is done, open the guide in the Guide Library. Under a step, "Change photo"
   (or "Pick a photo from the video") opens the picker: it asks for the same file again.

2. The shelf-photo reader
   Paint Index, "Read my paints from a photo", and give it any picture, for instance:
     ${shelfPhoto}
   The stand-in model "reads" a few labels off it, to confirm or leave out.

3. The shared guide page
   Open the guide, More, "Open on a tablet". It shows an address on this computer's
   network; open that address in another browser window (or on a tablet on the same
   Wi-Fi). That page is the shared guide. If no address is shown, this computer is on
   no network a tablet could reach.

Ctrl+C stops the app and the stand-ins.
`);

const stop = async () => {
  await app.stop();
  await Promise.all([gemini.close(), ollama.close()]);
  process.exit(0);
};
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
