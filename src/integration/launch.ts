import { tr } from '../core/language';
import { $, esc, messageOf } from '../ui/dom';
import { closeModal, modal, notice, showError } from '../ui/controls';
import { flush, state } from '../core/session';
import { archiveKey } from '../ui/password';

export async function launchStudio(demo = false) {
  const linked = !!state.tree.key;
  const start = async (copies: boolean) => {
    if (linked) flush();
    modal(tr('Opening Studio'), notice(tr('Preparing the active tree and its photo previews…')));
    const form = $('form');
    try {
      const { mount } = await import('./studio');
      await mount(linked, copies, form, demo);
    } catch (error) {
      if (form.isConnected) showError(messageOf(error));
    }
  };
  if (demo) return start(false);
  if (!linked) {
    modal(
      tr('Family Tree Studio'),
      notice(
        tr(
          'Explore eight charts, family books, relationships, timelines and calendars. Studio keeps working copies and snapshots in this browser. You can remove them from its start screen.',
        ),
      ) +
        notice(
          tr(
            'Open a .kinmap or GEDCOM file, try the example, or start a tree. Use Archive to bring it back here.',
          ),
        ),
      tr('Open Studio'),
      () => start(true),
    );
    return;
  }
  modal(
    tr('Open in Studio'),
    '<b>' +
      esc(state.tree.name) +
      '</b>' +
      notice(
        tr(
          'Explore charts and reports or edit this tree. Choose Archive in Studio to apply your changes here. Original photos, sources and attached files stay in the archive.',
        ),
      ) +
      notice(
        tr(
          'Studio’s Save button writes a separate .kinmap file with this tree and compressed photos. Export the .familytree archive for a complete backup.',
        ),
      ) +
      '<label class="studioChoice"><input name="copies" type="checkbox">' +
      tr('Keep Studio recovery copies in this browser') +
      (archiveKey ? tr(' (password protected)') : '') +
      '</label>',
    tr('Open Studio'),
    (fields) => start(!!fields.copies),
  );
}
export function displayStudio(on: boolean) {
  closeModal();
  $('toast').hidden = true;
  document.body.classList.toggle('in-studio', on);
  $('archive-style').setAttribute('media', on ? 'not all' : 'all');
  $('studio-style').setAttribute('media', on ? 'all' : 'not all');
  $('app').hidden = on || !state.tree.key;
  $('welcome').hidden = on || !!state.tree.key;
  $('root').hidden = !on;
}
