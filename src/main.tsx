import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { SharedGuidePage } from './components/SharedGuidePage.tsx';
import { loadSurfaces } from './paints/data/surface.ts';
import './index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Missing #root element in index.html.');
}
// The measured textures of the swatches: fetched beside the app, not ahead of it.
void loadSurfaces();
// A guide shared to a tablet over Wi-Fi opens by itself: no library, nothing to sign in to.
const shared = /^#\/shared\/([\w-]{16,})$/.exec(window.location.hash)?.[1];
createRoot(rootElement).render(shared ? <SharedGuidePage token={shared} /> : <App />);
