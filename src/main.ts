import { StrictMode, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { captureShell } from './app/file/standalone';
import { applyDeepLinkSettings, openDeepLinkDemo } from './app/lib/deeplink';
import { subscribe, getState } from './app/state/store';
import { syncPhotoUrls } from './app/ui/media';

const embedded = captureShell();
const link = applyDeepLinkSettings();
subscribe(() => {
  const session = getState().session;
  syncPhotoUrls(session?.media);
  document.title = session ? session.history.present.active.name + ' · Family Tree' : 'Family Tree';
});
if (!embedded && link.demo) void openDeepLinkDemo(link);
createRoot(document.getElementById('root')!).render(
  createElement(StrictMode, null, createElement(App, { embedded })),
);
