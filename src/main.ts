import { StrictMode, createElement } from 'react';
import { RouterProvider } from 'react-router/dom';
import { startRouter } from './app/state/pages';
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
});
const router = startRouter(() => createElement(App, { embedded }));
if (!embedded && link.demo) void openDeepLinkDemo(link);
createRoot(document.getElementById('root')!).render(
  createElement(StrictMode, null, createElement(RouterProvider, { router })),
);
