import { parentKinds } from '../../model/parents';
import { Camera, Ellipsis, Pencil, Plus, Crosshair, GitBranch, Heart, Link2, Merge, PanelRightOpen, Trash, UserPlus, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CARD_H, CARD_W, type CardBox } from '../../layout/types';
import { removePerson } from '../../model/ops';
import type { Person, TreeData } from '../../model/types';
import { apply, getState, select, setFocus, useApp } from '../../state/store';
import { openContextMenu, closeContextMenu, useUi } from '../../state/ui';
import { useNameOf } from '../format';
import { BranchDialog } from '../BranchDialog';
import { KinshipDialog } from '../KinshipDialog';
import { MergeDialog } from '../MergeDialog';
import { ConfirmDialog } from '../Modal';
import type { RelativeKind } from '../useAddRelative';

// Быстрые действия с карточкой на схеме:
//  - кнопки «+» вокруг выбранной карточки (родитель сверху, супруг справа,
//    ребёнок снизу, брат/сестра слева);
//  - меню по правой кнопке мыши или долгому нажатию.

const R = 11;

export function CardTools({ box, person, selected }: { box: CardBox; person: Person; selected: boolean }) {
  const { t } = useTranslation();
  const name = useNameOf()(person);
  const items = [
    { label: t('library.edit'), Icon: Pencil, x: CARD_W - 13, y: 14, run: () => select(person.id, 'main') },
    { label: t('photos.add'), Icon: Camera, x: CARD_W - 13, y: CARD_H - 15, run: () => select(person.id, 'photos') },
    {
      label: t('library.addRelative'),
      Icon: selected ? Ellipsis : Plus,
      x: selected ? CARD_W / 2 - 36 : CARD_W / 2,
      y: CARD_H,
      run: (el: SVGGElement) => {
        const rect = el.getBoundingClientRect();
        openContextMenu({ personId: person.id, x: rect.left, y: rect.bottom });
      },
    },
  ];
  return (
    <g transform={`translate(${box.x} ${box.y})`} className="card-tools">
      {items.map(({ label, Icon, x, y, run }) => (
        <g
          key={label}
          role="button"
          aria-label={label + ' · ' + name}
          tabIndex={0}
          transform={`translate(${x} ${y})`}
          onClick={(e) => {
            e.stopPropagation();
            run(e.currentTarget);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              run(e.currentTarget);
            }
          }}
        >
          <title>{label}</title>
          <circle r={12} />
          <Icon x={-7} y={-7} size={14} />
        </g>
      ))}
    </g>
  );
}

export function ParentSlots({ box, tree, onAdd }: { box: CardBox; tree: TreeData; onAdd: (personId: string, kind: RelativeKind) => void }) {
  const { t } = useTranslation();
  const nameOf = useNameOf();
  const id = box.personId;
  const roles = parentKinds(tree, id);
  if (!roles.length) return null;
  return (
    <g className="parent-slots" transform={`translate(${box.x} ${box.y})`}>
      {roles.map((kind) => {
        const x = kind === 'mother' ? CARD_W - 43 : 43;
        const title = parentTitle(t, kind) + ' · ' + nameOf(tree.people[id]);
        return (
          <g
            key={kind}
            role="button"
            aria-label={title}
            tabIndex={0}
            className={kind}
            onClick={(e) => {
              e.stopPropagation();
              onAdd(id, kind);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onAdd(id, kind);
              }
            }}
          >
            <title>{title}</title>
            <path d={`M${x} -12 V-6 H90 V0`} />
            <rect x={x - 42} y={-40} width={84} height={28} rx={8} />
            <text x={x} y={-22} textAnchor="middle">
              {t(kind === 'father' ? 'relations.addFather' : kind === 'mother' ? 'relations.addMother' : 'relations.addParent')}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** «Добавить отца» / «Добавить мать» / «Добавить родителя» */
function parentTitle(t: (k: string) => string, kind: RelativeKind): string {
  return t(kind === 'father' ? 'quick.father' : kind === 'mother' ? 'quick.mother' : 'quick.parent');
}

/** Кнопки «+» вокруг выбранной карточки (внутри SVG схемы) */
export function QuickAdd({
  box,
  tree,
  onAdd,
  scale,
}: {
  box: CardBox;
  tree: TreeData;
  onAdd: (personId: string, kind: RelativeKind) => void;
  /** Текущий масштаб схемы — кнопки держим одного размера на экране */
  scale: number;
}) {
  const { t } = useTranslation();
  const id = box.personId;
  const roles = parentKinds(tree, id);
  const pk = box.dir || scale < 0.5 ? (roles.length === 2 ? 'parent' : roles[0]) : null;
  // При отдалении кнопки не должны становиться крошечными: компенсируем масштаб (но не больше чем в 3 раза)
  const s = Math.min(3, Math.max(1, 1 / scale));
  // Кнопки — прямо на краях карточки: наружу выходит только половина кружка,
  // поэтому они не закрывают соседей (между супругами зазор всего 20)
  const gap = 0;
  const buttons: { kind: RelativeKind; x: number; y: number; title: string }[] = [
    ...(pk ? [{ kind: pk, x: box.x + CARD_W / 2, y: box.y - gap, title: parentTitle(t, pk) }] : []),
    { kind: 'spouse', x: box.x + CARD_W + gap, y: box.y + CARD_H / 2, title: t('quick.spouse') },
    { kind: 'child', x: box.x + CARD_W / 2, y: box.y + CARD_H + gap, title: t('quick.child') },
    { kind: 'sibling', x: box.x - gap, y: box.y + CARD_H / 2, title: t('quick.sibling') },
  ];
  return (
    <g className="quick-add">
      {buttons.map((b) => (
        <g
          key={b.title}
          className="quick-btn"
          transform={`translate(${b.x} ${b.y}) scale(${s})`}
          role="button"
          aria-label={b.title}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onAdd(id, b.kind);
            }
          }}
          onClick={(e) => {
            e.stopPropagation();
            onAdd(id, b.kind);
          }}
        >
          <title>{b.title}</title>
          <circle r={R + 6} className="quick-hit" />
          <circle r={R} />
          <path d="M -5 0 H 5 M 0 -5 V 5" />
        </g>
      ))}
    </g>
  );
}

/** Меню действий с человеком (правая кнопка / долгое нажатие) */
export function CardContextMenu({ onAdd }: { onAdd: (personId: string, kind: RelativeKind) => void }) {
  const { t } = useTranslation();
  const menu = useUi((s) => s.contextMenu);
  const tree = useApp((s) => s.session?.history.present.active);
  const nameOf = useNameOf();
  const ref = useRef<HTMLDivElement>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [kinship, setKinship] = useState<string | null>(null);
  const [merge, setMerge] = useState<string | null>(null);
  const [branch, setBranch] = useState<string | null>(null);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) closeContextMenu();
    };
    const opener = document.activeElement;
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]:enabled') ?? []);
    items[0]?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeContextMenu();
        if (opener instanceof HTMLElement || opener instanceof SVGElement) opener.focus({ preventScroll: true });
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length) {
        e.preventDefault();
        const current = items.indexOf(document.activeElement as HTMLButtonElement);
        items[(current + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('wheel', closeContextMenu, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', closeContextMenu);
    };
  }, [menu]);

  const person = menu && tree ? tree.people[menu.personId] : undefined;
  const run = (fn: () => void) => () => {
    closeContextMenu();
    fn();
  };
  // Меню не должно вылезать за край экрана
  const x = menu ? Math.max(4, Math.min(menu.x, window.innerWidth - 240)) : 0;
  const y = menu ? Math.max(4, Math.min(menu.y, window.innerHeight - 510)) : 0;
  const roles = person && tree ? parentKinds(tree, person.id) : [];
  const rootId = tree?.rootPersonId;

  return (
    <>
      {menu && person && (
        <div ref={ref} className="popover context-menu" style={{ left: x, top: y }} role="menu">
          <div className="context-title">{nameOf(person)}</div>
          <button type="button" role="menuitem" className="menu-item" onClick={run(() => select(person.id))}>
            <PanelRightOpen size={16} strokeWidth={1.75} /> {t('quick.open')}
          </button>
          <button type="button" role="menuitem" className="menu-item" onClick={run(() => setFocus(person.id))}>
            <Crosshair size={16} strokeWidth={1.75} /> {t('tree.center')}
          </button>
          <hr />
          {roles.map((pk) => (
            <button key={pk} type="button" role="menuitem" className="menu-item" onClick={run(() => onAdd(person.id, pk))}>
              <UserPlus size={16} strokeWidth={1.75} /> {parentTitle(t, pk)}
            </button>
          ))}
          <button type="button" role="menuitem" className="menu-item" onClick={run(() => onAdd(person.id, 'spouse'))}>
            <Heart size={16} strokeWidth={1.75} /> {t('quick.spouse')}
          </button>
          <button type="button" role="menuitem" className="menu-item" onClick={run(() => onAdd(person.id, 'child'))}>
            <UserPlus size={16} strokeWidth={1.75} /> {t('quick.child')}
          </button>
          <button type="button" role="menuitem" className="menu-item" onClick={run(() => onAdd(person.id, 'sibling'))}>
            <Users size={16} strokeWidth={1.75} /> {t('quick.sibling')}
          </button>
          {rootId && rootId !== person.id && (
            <>
              <hr />
              <button type="button" role="menuitem" className="menu-item" onClick={run(() => setKinship(person.id))}>
                <Link2 size={16} strokeWidth={1.75} /> {t('quick.kinship')}
              </button>
            </>
          )}
          <hr />
          <button type="button" role="menuitem" className="menu-item" onClick={run(() => setBranch(person.id))}>
            <GitBranch size={16} strokeWidth={1.75} /> {t('branch.menu')}
          </button>
          <button type="button" role="menuitem" className="menu-item" onClick={run(() => setMerge(person.id))}>
            <Merge size={16} strokeWidth={1.75} /> {t('merge.menu')}
          </button>
          <button type="button" role="menuitem" className="menu-item menu-item-danger" onClick={run(() => setConfirm(person.id))}>
            <Trash size={16} strokeWidth={1.75} /> {t('person.delete')}
          </button>
        </div>
      )}
      {confirm && tree?.people[confirm] && (
        <ConfirmDialog
          title={t('person.deleteTitle', { name: nameOf(tree.people[confirm]) })}
          text={t('person.deleteText')}
          confirmLabel={t('common.delete')}
          danger
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            const id = confirm;
            setConfirm(null);
            apply((tr) => removePerson(tr, id));
            if (getState().session?.selectedId === id) select(undefined);
          }}
        />
      )}
      {kinship && rootId && <KinshipDialog initialA={rootId} initialB={kinship} onClose={() => setKinship(null)} />}
      {merge && <MergeDialog initialA={merge} onClose={() => setMerge(null)} />}
      {branch && <BranchDialog personId={branch} onClose={() => setBranch(null)} />}
    </>
  );
}
