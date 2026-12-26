'use client';

import { isSymbol, takesIcon } from '@flowforge/core';
import type { Point } from '@flowforge/layout';
import {
  ClipboardText,
  Copy,
  CopySimple,
  CornersOut,
  MagicWand,
  PencilSimple,
  Play,
  Plus,
  Scissors,
  SelectionAll,
  Smiley,
  Trash,
  type Icon,
} from '@phosphor-icons/react';
import { ContextMenu } from 'radix-ui';
import type { ReactElement } from 'react';
import { copyToClipboard, duplicate, paste, tidyUp } from '../arrange';
import { insert, removeSelection, STEP } from '../editing';
import { hit } from '../hit';
import { useEditor } from '../store';

function Item({
  Glyph,
  shortcut,
  onRun,
  children,
}: {
  Glyph: Icon;
  shortcut?: string;
  onRun: () => void;
  children: string;
}) {
  return (
    <ContextMenu.Item className="menu-item" onSelect={onRun}>
      <Glyph aria-hidden weight="duotone" className="size-[18px] shrink-0 text-accent" />
      <span className="flex-1">{children}</span>
      {shortcut && <span className="text-xs text-muted">{shortcut}</span>}
    </ContextMenu.Item>
  );
}

const Line = () => <ContextMenu.Separator className="mx-2 my-1 h-px bg-line" />;

interface Props {
  /** The canvas. */
  children: ReactElement;
  /** Where the menu was opened, in the drawing. */
  at: Point | undefined;
  onFit(): void;
}

/** Right-click, or hold on a touch screen. Everything here can also be done without it. */
export function CanvasMenu({ children, at, onFit }: Props) {
  const { model, layout, selectedIds, selectedId, selectedEdgeId } = useEditor();
  const { startRename, setIconFor, playFlow, selectMany } = useEditor();
  const node = model?.nodes.find((n) => n.id === selectedId);

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          className="floating popover w-60"
          // Renaming moves the focus to the label, where it must stay.
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          {selectedIds.length > 0 ? (
            <>
              {node && !isSymbol(node.shape) && (
                <Item Glyph={PencilSimple} onRun={() => startRename(node.id)}>
                  Rename
                </Item>
              )}
              {node && takesIcon(node.shape) && (
                <Item Glyph={Smiley} onRun={() => setIconFor(node.id)}>
                  Choose an icon
                </Item>
              )}
              {node && (
                <Item Glyph={Play} onRun={() => playFlow(node.id)}>
                  Play from here
                </Item>
              )}
              {node && <Line />}
              <Item Glyph={CopySimple} shortcut="Ctrl D" onRun={() => void duplicate(selectedIds)}>
                Duplicate
              </Item>
              <Item Glyph={Copy} shortcut="Ctrl C" onRun={() => void copyToClipboard()}>
                Copy
              </Item>
              <Item
                Glyph={Scissors}
                shortcut="Ctrl X"
                onRun={() => void copyToClipboard().then(removeSelection)}
              >
                Cut
              </Item>
              <Line />
              <Item Glyph={Trash} shortcut="Del" onRun={() => void removeSelection()}>
                Delete
              </Item>
            </>
          ) : selectedEdgeId !== undefined ? (
            <Item Glyph={Trash} shortcut="Del" onRun={() => void removeSelection()}>
              Delete connection
            </Item>
          ) : (
            <>
              <Item
                Glyph={Plus}
                onRun={() =>
                  void insert(
                    STEP,
                    { at, groupId: at && layout ? hit(layout, at).groupId : undefined },
                    true,
                  )
                }
              >
                Add a step here
              </Item>
              <Item Glyph={ClipboardText} shortcut="Ctrl V" onRun={() => void paste(undefined, at)}>
                Paste
              </Item>
              <Line />
              <Item
                Glyph={SelectionAll}
                shortcut="Ctrl A"
                onRun={() => selectMany(model?.nodes.map((n) => n.id) ?? [])}
              >
                Select all
              </Item>
              {model?.nodes.some((n) => n.position) && (
                <Item Glyph={MagicWand} onRun={() => void tidyUp()}>
                  Tidy up
                </Item>
              )}
              <Item Glyph={CornersOut} onRun={onFit}>
                Fit to view
              </Item>
            </>
          )}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
