import Image from '@tiptap/extension-image';
import { ReactNodeViewRenderer } from '@tiptap/react';
import ImageNodeView from '@/components/tiptap/ImageNodeView';

/**
 * alt + width(%) + caption(figcaption) + 드래그 리사이즈 NodeView
 */
export const ResizableImage = Image.extend({
  name: 'image',
  draggable: true,

  addAttributes() {
    return {
      ...this.parent?.(),
      alt: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          if (element.tagName === 'FIGURE') {
            return element.querySelector('img')?.getAttribute('alt');
          }
          return element.getAttribute('alt');
        },
        renderHTML: (attributes) => {
          if (!attributes.alt) return {};
          return { alt: attributes.alt };
        },
      },
      title: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          if (element.tagName === 'FIGURE') {
            return element.querySelector('img')?.getAttribute('title');
          }
          return element.getAttribute('title');
        },
        renderHTML: (attributes) => {
          if (!attributes.title) return {};
          return { title: attributes.title };
        },
      },
      width: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const img =
            element.tagName === 'FIGURE' ? element.querySelector('img') : element;
          if (!img) return null;
          return (
            img.getAttribute('data-width') ||
            img.getAttribute('width') ||
            (img as HTMLElement).style?.width ||
            null
          );
        },
        // getHTML 시 node.renderHTML에서 쓰도록 속성으로 넘긴다
        renderHTML: (attributes: { width?: string | null }) => {
          if (!attributes.width) return {};
          return { 'data-width': attributes.width };
        },
      },
      caption: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          if (element.tagName === 'FIGURE') {
            return element.querySelector('figcaption')?.textContent?.trim() || null;
          }
          return element.getAttribute('data-caption');
        },
        renderHTML: (attributes: { caption?: string | null }) => {
          if (!attributes.caption) return {};
          return { 'data-caption': attributes.caption };
        },
      },
      src: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          if (element.tagName === 'FIGURE') {
            return element.querySelector('img')?.getAttribute('src');
          }
          return element.getAttribute('src');
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure',
        getAttrs: (element) => {
          const el = element as HTMLElement;
          const img = el.querySelector('img');
          if (!img?.getAttribute('src')) return false;
          return {};
        },
      },
      { tag: 'img[src]' },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const attrs = node.attrs as {
      src?: string | null;
      alt?: string | null;
      title?: string | null;
      width?: string | null;
      caption?: string | null;
    };
    const width = attrs.width || (HTMLAttributes['data-width'] as string | undefined) || null;
    const caption =
      attrs.caption || (HTMLAttributes['data-caption'] as string | undefined) || null;
    const style = width
      ? `width: ${width}; height: auto; max-width: 100%;`
      : 'max-width: 100%; height: auto;';

    const {
      'data-caption': _dc,
      'data-width': _dw,
      alt: _a,
      title: _t,
      src: _s,
      ...rest
    } = HTMLAttributes as Record<string, string | null | undefined>;

    const imgAttrs: Record<string, string> = {
      src: attrs.src || '',
      style,
      class:
        'max-w-full w-auto h-auto rounded-[2.5rem] shadow-2xl mx-auto border-8 border-white ring-1 ring-black/5',
      loading: 'lazy',
      ...Object.fromEntries(
        Object.entries(rest).filter(([, v]) => v != null && v !== ''),
      ),
    };
    if (attrs.alt) imgAttrs.alt = attrs.alt;
    if (attrs.title) imgAttrs.title = attrs.title;
    if (width) imgAttrs['data-width'] = width;

    if (caption) {
      return [
        'figure',
        { class: 'my-10 text-center' },
        ['img', imgAttrs],
        ['figcaption', { class: 'text-sm text-muted-foreground mt-3' }, caption],
      ];
    }

    return ['img', imgAttrs];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageNodeView);
  },
});
