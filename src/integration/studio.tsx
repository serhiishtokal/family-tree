import { localizeShell } from '../ui/language';
import { tr } from '../core/language';
import { releasePhotos } from '../studio/ui/media';
import { createRoot, type Root } from 'react-dom/client';
import { App } from '../studio/App';
import i18n from '../studio/i18n';
import {
  openSession,
  closeSession,
  flush,
  getState,
  setFocus,
  notify as studioNotice,
} from '../studio/state/store';
import { applyDeepLinkSettings, openDeepLinkDemo } from '../studio/lib/deeplink';
import { setView } from '../studio/state/view';
import { closeContextMenu, closeHelp } from '../studio/state/ui';
import { displayStudio } from './launch';
import { project, toArchive, type Projection } from './exchange';
import { adopt, state } from '../core/session';
import { archiveKey, useKey } from '../ui/password';
import { render } from '../ui/view';
import { notify } from '../ui/controls';
import { $ } from '../ui/dom';
import { resetPhotos } from '../media/photos';

let root: Root | undefined;
let projection: Projection | undefined;
export async function mount(linked: boolean, copies: boolean, form: HTMLElement, demo: boolean) {
  projection = undefined;
  if (linked) {
    const prepared = await project(state.tree, state.db);
    if (!form.isConnected || !$('dialog').open) return;
    projection = prepared.projection;
    setView({ mode: 'tree' });
    await openSession({
      tree: prepared.tree,
      media: prepared.media,
      key: archiveKey,
      syncedWithFile: true,
      localCopies: copies,
    });
    const focus = Object.values(prepared.tree.people).find((p) => p.gedcom?.xref === state.selected);
    if (focus) setFocus(focus.id);
    if (prepared.skipped) studioNotice('archive.skipped', { count: prepared.skipped }, 'error');
  }
  if (!form.isConnected || !$('dialog').open) {
    closeSession();
    return;
  }
  displayStudio(true);
  document.title = tr('Family Tree Studio');
  document.documentElement.lang = i18n.language;
  root = createRoot($('root'));
  root.render(<App />);
  if (demo) await openDeepLinkDemo(applyDeepLinkSettings());
}
export function linkedSession() {
  const session = getState().session;
  return projection && session?.history.present.id === projection.baseline.id ? projection : undefined;
}
export async function leave(apply: boolean) {
  const session = getState().session;
  const link = linkedSession();
  if (session?.savingToFile) throw Error('Wait for the current file save to finish.');
  await flush();
  if (getState().session?.revision !== session?.revision) throw Error('The tree changed. Please try again.');
  let message = '';
  if (session && apply) {
    const { library, copy } = toArchive(state.db, session.history.present, session.media, link);
    adopt(library);
    if (!archiveKey && session.key) useKey(session.key);
    resetPhotos();
    message =
      link && copy
        ? tr('Saved as a new tree. Attachments for removed people remain in the original.')
        : tr('Changes applied. Export the archive to keep them.');
  }
  root?.unmount();
  root = undefined;
  releasePhotos();
  closeSession();
  closeHelp();
  closeContextMenu();
  projection = undefined;
  document.documentElement.removeAttribute('data-theme');
  localizeShell();
  displayStudio(false);
  if (state.tree.key) render();
  if (message) notify(message);
}
