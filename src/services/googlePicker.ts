import firebaseConfig from '../../firebase-applet-config.json';
import type { DriveFileItem, SavedRootFolder } from '../types/paintingGuide';

declare global {
  interface Window {
    gapi?: {
      load: (apiName: string, callback: () => void) => void;
    };
    google?: {
      picker?: {
        PickerBuilder: new () => PickerBuilderInstance;
        DocsView: new (viewId?: string) => DocsViewInstance;
        ViewId: {
          DOCS: string;
          DOCS_VIDEOS: string;
          DOCS_IMAGES: string;
          FOLDERS: string;
        };
        DocsViewMode?: {
          LIST: string;
          GRID: string;
        };
        Feature: {
          MULTISELECT_ENABLED: string;
          NAV_HIDDEN: string;
        };
        Action: {
          PICKED: string;
          CANCEL: string;
        };
      };
    };
  }
}

interface DocsViewInstance {
  setIncludeFolders(enabled: boolean): DocsViewInstance;
  setSelectFolderEnabled(enabled: boolean): DocsViewInstance;
  setMimeTypes(mimeTypes: string): DocsViewInstance;
  setParent(parentId: string): DocsViewInstance;
  setMode(mode: string): DocsViewInstance;
}

interface PickerResponseData {
  action: string;
  docs?: Array<{
    id: string;
    name: string;
    mimeType: string;
    sizeBytes?: number;
    url?: string;
    iconUrl?: string;
    lastEditedUtc?: number;
    parentId?: string;
  }>;
}

interface PickerInstance {
  setVisible(visible: boolean): void;
}

interface PickerBuilderInstance {
  addView(view: string | DocsViewInstance): PickerBuilderInstance;
  enableFeature(feature: string): PickerBuilderInstance;
  setAppId(appId: string): PickerBuilderInstance;
  setOAuthToken(token: string): PickerBuilderInstance;
  setOrigin(origin: string): PickerBuilderInstance;
  setTitle(title: string): PickerBuilderInstance;
  setCallback(cb: (data: PickerResponseData) => void): PickerBuilderInstance;
  build(): PickerInstance;
}

const VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-matroska',
  'video/x-msvideo',
  'video/mpeg',
  'video/3gpp',
  'video/ogg',
  'video/x-m4v',
].join(',');

let pickerLoadPromise: Promise<void> | null = null;

function getCloudProjectNumber(): string {
  // Google Picker requires the numeric Cloud Project Number (messagingSenderId)
  // so selecting files grants drive.file access to this app's OAuth client.
  if (firebaseConfig.messagingSenderId) {
    return String(firebaseConfig.messagingSenderId);
  }
  const clientId = String(firebaseConfig.oAuthClientId || '');
  const prefix = clientId.split('-')[0];
  return /^\d+$/.test(prefix) ? prefix : '';
}

function getPickerOrigin(): string {
  if (
    typeof window !== 'undefined' &&
    window.location.ancestorOrigins &&
    window.location.ancestorOrigins.length > 0
  ) {
    // DOMStringList has no .at(), so copy it into an array first.
    const topOrigin = Array.from(window.location.ancestorOrigins).at(-1);
    if (topOrigin) {return topOrigin;}
  }
  return window.location.origin;
}

function loadGooglePickerApi(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(
      new Error('Google Picker is only available in the browser.')
    );
  }
  if (window.google?.picker) {
    return Promise.resolve();
  }
  if (pickerLoadPromise) {
    return pickerLoadPromise;
  }

  pickerLoadPromise = new Promise<void>((resolve, reject) => {
    const loadPickerModule = () => {
      if (!window.gapi) {
        pickerLoadPromise = null;
        reject(new Error('Google API script loaded without gapi.'));
        return;
      }
      window.gapi.load('picker', () => {
        if (window.google?.picker) {
          resolve();
        } else {
          pickerLoadPromise = null;
          reject(new Error('Google Picker module did not initialize.'));
        }
      });
    };

    if (window.gapi) {
      loadPickerModule();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://apis.google.com/js/api.js"]'
    );
    if (existing) {
      existing.addEventListener('load', loadPickerModule, { once: true });
      existing.addEventListener(
        'error',
        () => {
          pickerLoadPromise = null;
          reject(new Error('Could not load Google Picker script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = loadPickerModule;
    script.onerror = () => {
      pickerLoadPromise = null;
      reject(new Error('Could not load Google Picker script.'));
    };
    document.head.append(script);
  });

  return pickerLoadPromise;
}

export async function pickDriveVideos(
  accessToken: string,
  parentFolderId?: string
): Promise<Array<DriveFileItem>> {
  await loadGooglePickerApi();
  const pickerApi = window.google?.picker;
  if (!pickerApi) {
    throw new Error('Google Picker is unavailable.');
  }

  return new Promise((resolve) => {
    // Tab 1: Folder-navigable view so the user can open their specific painting folder
    // and select one or all videos inside it without sharing the rest of Drive.
    const folderBrowseView = new pickerApi.DocsView(pickerApi.ViewId.DOCS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(false)
      .setMimeTypes(VIDEO_MIME_TYPES);

    if (parentFolderId && parentFolderId !== 'root') {
      folderBrowseView.setParent(parentFolderId);
    } else {
      folderBrowseView.setParent('root');
    }

    if (pickerApi.DocsViewMode?.LIST) {
      folderBrowseView.setMode(pickerApi.DocsViewMode.LIST);
    }

    // Tab 2: Quick all-videos view
    const allVideosView = new pickerApi.DocsView(pickerApi.ViewId.DOCS_VIDEOS);

    const builder = new pickerApi.PickerBuilder()
      .setTitle('Open your painting folder and select videos to extract')
      .addView(folderBrowseView)
      .addView(allVideosView)
      .enableFeature(pickerApi.Feature.MULTISELECT_ENABLED)
      .setOAuthToken(accessToken)
      .setOrigin(getPickerOrigin());

    const appId = getCloudProjectNumber();
    if (appId) {
      builder.setAppId(appId);
    }

    const picker = builder
      .setCallback((data) => {
        if (data.action === pickerApi.Action.PICKED && data.docs) {
          const items: Array<DriveFileItem> = data.docs
            .filter(
              (doc) => doc.mimeType !== 'application/vnd.google-apps.folder'
            )
            .map((doc) => ({
              id: doc.id,
              name: doc.name,
              mimeType: doc.mimeType || 'video/mp4',
              size: doc.sizeBytes ? String(doc.sizeBytes) : undefined,
              webViewLink: doc.url,
              isAppAuthorized: true,
              modifiedTime: doc.lastEditedUtc
                ? new Date(doc.lastEditedUtc).toISOString()
                : undefined,
            }));
          resolve(items);
        } else if (data.action === pickerApi.Action.CANCEL) {
          resolve([]);
        }
      })
      .build();

    picker.setVisible(true);
  });
}

export async function pickDriveImages(
  accessToken: string
): Promise<Array<DriveFileItem>> {
  await loadGooglePickerApi();
  const pickerApi = window.google?.picker;
  if (!pickerApi) {
    throw new Error('Google Picker is unavailable.');
  }

  return new Promise((resolve) => {
    const imageView = new pickerApi.DocsView(pickerApi.ViewId.DOCS_IMAGES)
      .setIncludeFolders(true);

    const builder = new pickerApi.PickerBuilder()
      .setTitle('Select finished model photos from Google Drive')
      .addView(imageView)
      .enableFeature(pickerApi.Feature.MULTISELECT_ENABLED)
      .setOAuthToken(accessToken)
      .setOrigin(getPickerOrigin());

    const appId = getCloudProjectNumber();
    if (appId) {
      builder.setAppId(appId);
    }

    const picker = builder
      .setCallback((data) => {
        if (data.action === pickerApi.Action.PICKED && data.docs) {
          const items: Array<DriveFileItem> = data.docs.map((doc) => ({
            id: doc.id,
            name: doc.name,
            mimeType: doc.mimeType || 'image/jpeg',
            size: doc.sizeBytes ? String(doc.sizeBytes) : undefined,
            webViewLink: doc.url,
            isAppAuthorized: true,
          }));
          resolve(items);
        } else if (data.action === pickerApi.Action.CANCEL) {
          resolve([]);
        }
      })
      .build();

    picker.setVisible(true);
  });
}

export async function pickDriveFolder(
  accessToken: string
): Promise<SavedRootFolder | null> {
  await loadGooglePickerApi();
  const pickerApi = window.google?.picker;
  if (!pickerApi) {
    throw new Error('Google Picker is unavailable.');
  }

  return new Promise((resolve) => {
    const foldersView = new pickerApi.DocsView(pickerApi.ViewId.FOLDERS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(true)
      .setMimeTypes('application/vnd.google-apps.folder')
      .setParent('root');

    if (pickerApi.DocsViewMode?.LIST) {
      foldersView.setMode(pickerApi.DocsViewMode.LIST);
    }

    const builder = new pickerApi.PickerBuilder()
      .setTitle('Choose your Painting Tutorials root folder')
      .addView(foldersView)
      .setOAuthToken(accessToken)
      .setOrigin(getPickerOrigin());

    const appId = getCloudProjectNumber();
    if (appId) {
      builder.setAppId(appId);
    }

    const picker = builder
      .setCallback((data) => {
        if (data.action === pickerApi.Action.PICKED && data.docs?.[0]) {
          const folder = data.docs[0];
          resolve({
            id: folder.id,
            name: folder.name || 'Painting Folder',
          });
        } else if (data.action === pickerApi.Action.CANCEL) {
          resolve(null);
        }
      })
      .build();

    picker.setVisible(true);
  });
}
