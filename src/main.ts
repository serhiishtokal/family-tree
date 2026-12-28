import { startLanguage } from './ui/language';
import { shortcutKey, tr } from './core/language';
import { launchStudio } from './integration/launch';
import { protectArchive } from './ui/password';
import { watchPhotos } from './media/photos';
import { relativesMenu, bindMap, pan, zoom, dragged, draw, fit, resetZoom } from './visualization/viewport';
import {
  gotoPerson,
  pick,
  searchResults,
  register,
  treeMenu,
  filesMenu,
  render,
  turnPage,
  panel,
} from './ui/view';
import { startFiles, exportArchive, importFile, exportGED, help } from './ui/files';
import { $ } from './ui/dom';
import { state, switchTree } from './core/session';
import { dismiss, pop, btn, closeModal } from './ui/controls';
import { undo, transact } from './ui/transactions';
import { nameTree, personForm, familyForm, deletePerson, addPhoto, photoModal } from './ui/forms';
import { addAttachments, getAttachment, removeAttachment } from './ui/attachments';
startLanguage(() => render(true));
watchPhotos();
bindMap(gotoPerson, pick);
startFiles();
if (new URLSearchParams(location.hash.slice(1)).has('demo') && !$('dialog').open) void launchStudio(true);
$('search').oninput = searchResults;
$('search').onfocus = searchResults;
$('search').onkeydown = (e) => {
  if (e.key === 'Enter') {
    const el = $('results').querySelector<HTMLElement>('[data-id]');
    if (!$('results').hidden && el) gotoPerson(el.dataset.id!);
  }
  if (e.key === 'Escape') {
    state.query = '';
    $('search').value = '';
    dismiss();
    if (state.view === 'people') register();
    $('search').blur();
  }
};
document.addEventListener('keydown', (e) => {
  if (document.body.classList.contains('in-studio')) return;
  if ($('dialog').open || !state.tree.key) {
    if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === 's') e.preventDefault();
    return;
  }
  if (e.key === 'Escape') dismiss();
  if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === 's') {
    e.preventDefault();
    exportArchive();
    return;
  }
  if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return;
  if (e.key === '/') {
    e.preventDefault();
    $('search').focus();
  }
  if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === 'z') {
    e.preventDefault();
    undo();
  }
  if (state.view === 'tree' && e.key.startsWith('Arrow')) {
    e.preventDefault();
    pan(
      e.key === 'ArrowRight' ? -75 : e.key === 'ArrowLeft' ? 75 : 0,
      e.key === 'ArrowDown' ? -75 : e.key === 'ArrowUp' ? 75 : 0,
    );
  }
  if (state.view === 'tree' && ['+', '=', '-'].includes(e.key) && !e.ctrlKey && !e.metaKey)
    zoom(e.key === '-' ? 0.8 : 1.25);
});
document.addEventListener('change', (e) => {
  if (document.body.classList.contains('in-studio')) return;
  if (!(e.target instanceof HTMLSelectElement)) return;
  if (e.target.id === 'filter' || e.target.id === 'sort') {
    if (e.target.id === 'filter') state.filterMode = e.target.value;
    else state.sortMode = e.target.value;
    register();
    $('register').scrollTop = 0;
  }
});
document.addEventListener('click', (e) => {
  if (document.body.classList.contains('in-studio')) return;
  if (!(e.target instanceof Element)) return;
  const b = e.target.closest<HTMLButtonElement>('button[data-act]');
  if (!e.target.closest('#searchBox') || b) $('results').hidden = true;
  $('menu').hidden = true;
  if (!b || b.disabled) return;
  if (b.closest('.card') && dragged() && e.detail !== 0) return;
  const { act, id = '' } = b.dataset;
  switch (act) {
    case 'trees':
      return treeMenu(b);
    case 'files':
      return filesMenu(b);
    case 'switch':
      switchTree(id);
      render();
      break;
    case 'newTree':
      return nameTree(false);
    case 'rename':
      return nameTree(true);
    case 'undo':
      return undo();
    case 'studio':
      return launchStudio();
    case 'protect':
      return protectArchive();
    case 'view':
      if (id === 'studio') return launchStudio();
      state.query = '';
      state.view = id;
      state.filterMode = 'All';
      if (state.view === 'tree' && state.selected) state.focus = state.selected;
      render();
      $('register').scrollTop = 0;
      break;
    case 'prevPage':
      return turnPage(-1);
    case 'nextPage':
      return turnPage(1);
    case 'cardAdd':
      return relativesMenu(b, id);
    case 'cardEdit':
      return personForm('edit', id);
    case 'cardPhoto':
      return addPhoto(id);
    case 'father':
    case 'mother':
    case 'parent':
    case 'child':
    case 'partner':
    case 'sibling':
      return personForm('relative', id, act);
    case 'select':
      pick(id);
      break;
    case 'mode':
      state.mode = id;
      state.focus = state.selected || state.focus;
      draw();
      break;
    case 'pane':
      state.pane = id;
      panel();
      break;
    case 'goto':
      return gotoPerson(id);
    case 'focus':
      state.mode = 'family';
      return gotoPerson(state.selected);
    case 'home':
      state.mode = 'family';
      return gotoPerson(state.tree.home || state.D.people[0]?.id);
    case 'fit':
      return fit();
    case 'zoomIn':
      return zoom(1.25);
    case 'zoomOut':
      return zoom(0.8);
    case 'resetZoom':
      return resetZoom();
    case 'source':
      state.sourceId = id;
      state.view = 'sources';
      render();
      $('register').scrollTop = 0;
      break;
    case 'closePanel':
      state.openPanel = false;
      panel();
      if (state.view === 'tree') draw(false);
      else register();
      break;
    case 'add':
      return personForm('add');
    case 'edit':
      return personForm('edit');
    case 'relative':
      return personForm('relative');
    case 'editFamily':
      return familyForm(id);
    case 'more':
      return pop(
        b,
        btn('setHome', tr('Make home person'), 'home') +
          btn('addPhoto', tr('Add a portrait'), 'image') +
          btn('delete', tr('Delete person'), 'delete', 'dangerText'),
      );
    case 'setHome':
      transact(
        () => {
          state.tree.home = state.selected;
        },
        tr('Home person changed'),
        false,
      );
      break;
    case 'delete':
      return deletePerson();
    case 'addPhoto':
      return addPhoto();
    case 'attach':
      return addAttachments();
    case 'getAttachment':
      return getAttachment(id);
    case 'removeAttachment':
      return removeAttachment(id);
    case 'photo':
      return photoModal(id);
    case 'openArchive':
      return $('archiveFile').click();
    case 'exportArchive':
      return exportArchive();
    case 'save':
      return exportArchive(true);
    case 'import':
      return importFile();
    case 'export':
      return exportGED();
    case 'help':
      return help();
    case 'cancel':
      return closeModal();
  }
});
window.addEventListener('resize', () => {
  if (document.body.classList.contains('in-studio')) return;
  dismiss();
  if (state.view === 'tree' && !$('dialog').open) fit();
});
window.addEventListener('beforeunload', (event) => {
  if (state.dirty) {
    event.preventDefault();
    event.returnValue = '';
  }
});
