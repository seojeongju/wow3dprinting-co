import Image from '@tiptap/extension-image';

/**
 * alt + width(%) 지원 이미지 — 버블 메뉴에서 SEO·레이아웃 조절
 */
export const ResizableImage = Image.extend({
  name: 'image',

  addAttributes() {
    return {
      ...this.parent?.(),
      alt: {
        default: null,
        parseHTML: (element) => element.getAttribute('alt'),
        renderHTML: (attributes) => {
          if (!attributes.alt) return {};
          return { alt: attributes.alt };
        },
      },
      title: {
        default: null,
        parseHTML: (element) => element.getAttribute('title'),
        renderHTML: (attributes) => {
          if (!attributes.title) return {};
          return { title: attributes.title };
        },
      },
      width: {
        default: null,
        parseHTML: (element) => {
          const w = element.getAttribute('width') || element.style.width;
          return w || null;
        },
        renderHTML: (attributes) => {
          if (!attributes.width) return {};
          const w = String(attributes.width);
          return {
            width: w.endsWith('%') ? undefined : w,
            style: `width: ${w}; height: auto; max-width: 100%;`,
          };
        },
      },
    };
  },
});
