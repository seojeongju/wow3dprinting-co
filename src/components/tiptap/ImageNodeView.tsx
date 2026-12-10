'use client';

import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { useCallback, useRef, useState } from 'react';

/**
 * 드래그 리사이즈 + 캡션 입력 NodeView
 */
export default function ImageNodeView({
  node,
  updateAttributes,
  selected,
  editor,
}: NodeViewProps) {
  const { src, alt, width, caption } = node.attrs as {
    src: string;
    alt?: string | null;
    width?: string | null;
    caption?: string | null;
  };
  const imgRef = useRef<HTMLImageElement>(null);
  const [dragging, setDragging] = useState(false);

  const startResize = useCallback(
    (e: React.MouseEvent, corner: 'se' | 'sw') => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const el = imgRef.current;
      if (!el) return;
      const startWidth = el.getBoundingClientRect().width;
      const parentWidth = el.parentElement?.getBoundingClientRect().width || startWidth;
      setDragging(true);

      const onMove = (ev: MouseEvent) => {
        const dx = corner === 'se' ? ev.clientX - startX : startX - ev.clientX;
        const nextPx = Math.max(120, Math.min(parentWidth, startWidth + dx));
        const pct = Math.round((nextPx / parentWidth) * 100);
        updateAttributes({ width: `${Math.max(15, Math.min(100, pct))}%` });
      };
      const onUp = () => {
        setDragging(false);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [updateAttributes],
  );

  return (
    <NodeViewWrapper
      className={`my-8 relative group ${selected ? 'ring-2 ring-primary/40 rounded-3xl' : ''}`}
      data-drag-handle
    >
      <figure className="m-0 flex flex-col items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          src={src}
          alt={alt || ''}
          title={alt || undefined}
          contentEditable={false}
          draggable={false}
          className="max-w-full h-auto rounded-[2rem] shadow-xl border-4 border-white ring-1 ring-black/5"
          style={{
            width: width || '100%',
            cursor: dragging ? 'ew-resize' : undefined,
          }}
        />
        {selected && editor.isEditable ? (
          <>
            <button
              type="button"
              aria-label="왼쪽 리사이즈"
              onMouseDown={(e) => startResize(e, 'sw')}
              className="absolute left-[8%] bottom-14 w-3.5 h-3.5 rounded-full bg-primary border-2 border-white shadow cursor-ew-resize"
            />
            <button
              type="button"
              aria-label="오른쪽 리사이즈"
              onMouseDown={(e) => startResize(e, 'se')}
              className="absolute right-[8%] bottom-14 w-3.5 h-3.5 rounded-full bg-primary border-2 border-white shadow cursor-ew-resize"
            />
          </>
        ) : null}
        <figcaption className="w-full max-w-2xl mt-3 px-2">
          <input
            type="text"
            value={caption || ''}
            placeholder="이미지 캡션 (선택)"
            onChange={(e) => updateAttributes({ caption: e.target.value })}
            className="w-full text-center text-sm text-muted-foreground bg-transparent border-b border-dashed border-muted-foreground/30 focus:border-primary outline-none py-1"
          />
        </figcaption>
      </figure>
    </NodeViewWrapper>
  );
}
