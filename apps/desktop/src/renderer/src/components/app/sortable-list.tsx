// Drag to reorder (components.md `SortableList`): a handle per entry for the mouse and for Space and
// the arrow keys, and Alt+↑/↓ anywhere on an entry. Moves are announced. Classic dnd-kit: it adds no
// <style> tag, so the CSP holds (decision 0046).
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { GripVerticalIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { cn } from 'cn';

interface SortableEntry {
  id: string;
  /** Names the entry in its handle and in announcements. */
  name: string;
}

export function SortableList<T extends SortableEntry>({
  entries,
  label,
  disabled,
  onMove,
  children,
}: {
  entries: T[];
  label: string;
  disabled: boolean;
  /** Must show the new order at once: the list draws what it is given. */
  onMove: (id: string, to: number) => void;
  /** One entry; `handle` is its drag handle, or null when the list can't be changed. */
  children: (entry: T, handle: React.ReactNode) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const [said, setSaid] = useState('');
  const sensors = useSensors(
    // A few pixels first, so a click on the handle isn't a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const indexOf = (id: UniqueIdentifier | undefined) => entries.findIndex((each) => each.id === id);
  const place = (id: UniqueIdentifier, at: UniqueIdentifier | undefined) => ({
    name: entries[indexOf(id)]?.name ?? '',
    place: indexOf(at) + 1,
    count: entries.length,
  });

  const move = (id: string, to: number) => {
    if (to < 0 || to >= entries.length) return;
    const focused = document.activeElement;
    onMove(id, to);
    setSaid(t('sortable.moved', { ...place(id, id), place: to + 1 }));
    // Moving its element in the page can drop the focus.
    requestAnimationFrame(() => {
      if (focused instanceof HTMLElement && focused.isConnected) focused.focus();
    });
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const to = indexOf(over?.id);
    if (over && active.id !== over.id && to >= 0) onMove(String(active.id), to);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{
        screenReaderInstructions: { draggable: t('sortable.instructions') },
        announcements: {
          onDragStart: ({ active }) => t('sortable.lifted', place(active.id, active.id)),
          onDragOver: ({ active, over }) => t('sortable.over', place(active.id, over?.id)),
          onDragEnd: ({ active, over }) => t('sortable.moved', place(active.id, over?.id)),
          onDragCancel: ({ active }) => t('sortable.cancelled', place(active.id, active.id)),
        },
      }}
    >
      <SortableContext items={entries} strategy={verticalListSortingStrategy} disabled={disabled}>
        <ul aria-label={label} className="flex flex-col gap-2">
          {entries.map((entry, index) => (
            <SortableRow
              key={entry.id}
              entry={entry}
              disabled={disabled}
              onStep={(step) => {
                move(entry.id, index + step);
              }}
            >
              {(handle) => children(entry, handle)}
            </SortableRow>
          ))}
        </ul>
      </SortableContext>
      <p role="status" className="sr-only">
        {said}
      </p>
    </DndContext>
  );
}

function SortableRow({
  entry,
  disabled,
  onStep,
  children,
}: {
  entry: SortableEntry;
  disabled: boolean;
  onStep: (step: 1 | -1) => void;
  children: (handle: React.ReactNode) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const {
    setNodeRef,
    setActivatorNodeRef,
    listeners,
    attributes,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: entry.id });
  const handle = disabled ? null : (
    <Button
      ref={setActivatorNodeRef}
      variant="ghost"
      size="icon-sm"
      aria-label={t('sortable.move', { name: entry.name })}
      aria-describedby={attributes['aria-describedby']}
      className="flex-none cursor-grab touch-none text-muted-foreground"
      {...listeners}
    >
      <GripVerticalIcon aria-hidden />
    </Button>
  );
  return (
    // The shortcut works from the controls inside the entry; the entry itself takes no focus.
    // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions -- see above
    <li
      ref={setNodeRef}
      style={{
        transform: transform
          ? `translate3d(0, ${String(Math.round(transform.y))}px, 0)`
          : undefined,
        transition,
      }}
      className={cn(isDragging && 'relative z-10 opacity-80')}
      onKeyDown={(event) => {
        if (disabled || !event.altKey || event.ctrlKey || event.metaKey || isDragging) return;
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        onStep(event.key === 'ArrowUp' ? -1 : 1);
      }}
    >
      {children(handle)}
    </li>
  );
}
