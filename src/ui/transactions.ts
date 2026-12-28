import { tr } from '../core/language';
import { change, undoChange } from '../core/session';
import { showError, closeModal, notify } from './controls';
import { messageOf } from './dom';
import { render } from './view';
export function transact(fn: () => void, message: string, topology = true) {
  try {
    change(fn, topology);
  } catch (e) {
    showError(messageOf(e));
    return;
  }
  closeModal();
  render(!topology);
  notify(message);
}
export function undo() {
  if (!undoChange()) return;
  render();
  notify(tr('Last change undone'));
}
