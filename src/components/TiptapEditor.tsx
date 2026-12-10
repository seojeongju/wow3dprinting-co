'use client';

import { useEditor, EditorContent } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { StarterKit } from '@tiptap/starter-kit';
import { Link } from '@tiptap/extension-link';
import { Underline } from '@tiptap/extension-underline';
import { TextAlign } from '@tiptap/extension-text-align';
import { Table } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TableHeader } from '@tiptap/extension-table-header';
import { TableCell } from '@tiptap/extension-table-cell';
import { Youtube } from '@tiptap/extension-youtube';
import { Placeholder } from '@tiptap/extension-placeholder';
import { Highlight } from '@tiptap/extension-highlight';
import { Video } from '@/lib/tiptap-extensions/Video';
import { ResizableImage } from '@/lib/tiptap-extensions/ResizableImage';
import { buildEditorStats } from '@/lib/editor-stats';
import { 
  Image as ImageIcon, 
  Video as VideoIcon, 
  Quote, 
  Minus, 
  Link as LinkIcon, 
  Table as TableIcon, 
  Code, 
  Bold, 
  Italic, 
  Underline as UnderlineIcon, 
  Strikethrough, 
  AlignLeft, 
  AlignCenter, 
  AlignRight, 
  List, 
  ListOrdered,
  Trash2,
  Undo,
  Redo,
  Wand2,
  Expand,
  Minimize2,
  Loader2,
  CircleHelp,
  Link2,
  Search,
  Replace,
  Highlighter,
  Slash,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';

type SlashCommand = {
  id: string;
  label: string;
  hint: string;
  keywords: string[];
  run: (editor: Editor) => void;
};

type InlineAssistAction = 'rewrite' | 'expand' | 'shorten';

interface TiptapEditorProps {
  content: string;
  onChange: (content: string) => void;
  /** 미디어 업로드 시 ADMIN_PASSWORD 폴백 (세션 없을 때) */
  adminPassword?: string;
  /** 선택 텍스트 변경 시 (문장 어시스턴트 연동) */
  onSelectionTextChange?: (text: string) => void;
}

export default function TiptapEditor({
  content,
  onChange,
  adminPassword = '',
  onSelectionTextChange,
}: TiptapEditorProps) {
  const [isHtmlMode, setIsHtmlMode] = useState(false);
  const [htmlContent, setHtmlContent] = useState(content);
  const [inlineBusy, setInlineBusy] = useState<InlineAssistAction | null>(null);
  const [relatedOpen, setRelatedOpen] = useState(false);
  const [relatedQ, setRelatedQ] = useState('');
  const [relatedHits, setRelatedHits] = useState<Array<{ id: number; title: string; slug: string }>>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState('');
  const [slashIndex, setSlashIndex] = useState(0);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [selectedPlain, setSelectedPlain] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const onSelectionRef = useRef(onSelectionTextChange);
  onSelectionRef.current = onSelectionTextChange;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        bulletList: { HTMLAttributes: { class: 'list-disc ml-6 space-y-2' } },
        orderedList: { HTMLAttributes: { class: 'list-decimal ml-6 space-y-2' } },
        heading: { HTMLAttributes: { class: 'font-black italic tracking-tighter uppercase leading-tight mt-8 mb-4 hover:text-primary transition-colors' } },
        blockquote: { HTMLAttributes: { class: 'border-l-4 border-primary pl-6 py-4 my-8 bg-primary/5 rounded-r-3xl italic text-xl font-medium text-gray-700' } },
      }),
      ResizableImage.configure({
        allowBase64: false,
        HTMLAttributes: {
          class: 'max-w-full w-auto h-auto rounded-[2.5rem] shadow-2xl mx-auto my-12 border-8 border-white ring-1 ring-black/5 hover:scale-[1.02] transition-transform duration-500',
        },
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: 'text-primary underline underline-offset-4',
          rel: 'noopener noreferrer',
        },
      }),
      Underline,
      Video.configure({
        HTMLAttributes: {
          class: 'max-w-full w-full h-auto rounded-[2.5rem] shadow-2xl mx-auto my-12 border-8 border-white ring-1 ring-black/5',
        },
      }),
      TextAlign.configure({
        types: ['heading', 'paragraph', 'image', 'video'],
      }),
      Table.configure({
        resizable: true,
        HTMLAttributes: {
          class: 'border-collapse table-auto w-full my-8 bg-white rounded-3xl overflow-hidden shadow-xl border border-gray-100',
        },
      }),
      TableRow,
      TableHeader,
      TableCell,
      Youtube.configure({
        width: 840,
        height: 480,
        HTMLAttributes: {
          class: 'rounded-[2.5rem] shadow-2xl mx-auto my-12 aspect-video w-full border-8 border-white ring-1 ring-black/5',
        },
      }),
      Placeholder.configure({
        placeholder: '당신의 멋진 기사를 이곳에 작성하세요...',
        emptyEditorClass: 'is-editor-empty before:content-[attr(data-placeholder)] before:text-gray-300 before:absolute before:pointer-events-none',
      }),
      Highlight,
    ],
    content: content,
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      onChange(html);
      setHtmlContent(html);

      // `/` 슬래시 커맨드 감지 (문단 시작 또는 공백 뒤)
      const { $from } = editor.state.selection;
      const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\0');
      const match = textBefore.match(/(?:^|\s)\/([^\s\n]*)$/);
      if (match) {
        setSlashOpen(true);
        setSlashQuery(match[1] || '');
        setSlashIndex(0);
      } else {
        setSlashOpen(false);
        setSlashQuery('');
      }
    },
    onSelectionUpdate: ({ editor }) => {
      const text = editor.state.selection.empty
        ? ''
        : editor.state.doc.textBetween(
            editor.state.selection.from,
            editor.state.selection.to,
            ' ',
          );
      const trimmed = text.trim();
      setSelectedPlain(trimmed);
      onSelectionRef.current?.(trimmed);
    },
  });

  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content);
    }
  }, [content, editor]);

  const runInlineAssist = useCallback(
    async (action: InlineAssistAction) => {
      if (!editor || editor.state.selection.empty || inlineBusy) return;
      const selected = editor.state.doc
        .textBetween(editor.state.selection.from, editor.state.selection.to, ' ')
        .trim();
      if (!selected) return;

      setInlineBusy(action);
      try {
        const res = await fetch('/api/admin/ai/assist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            text: selected,
            password: adminPassword || undefined,
          }),
        });
        const data = (await res.json()) as { success?: boolean; result?: string; message?: string };
        if (!res.ok || !data.success || !data.result) {
          throw new Error(data.message || '인라인 AI 실패');
        }
        editor.chain().focus().insertContent(data.result).run();
      } catch (err) {
        alert(err instanceof Error ? err.message : '인라인 AI 오류');
      } finally {
        setInlineBusy(null);
      }
    },
    [adminPassword, editor, inlineBusy],
  );

  const addImage = useCallback(() => fileInputRef.current?.click(), []);
  const addVideo = useCallback(() => videoInputRef.current?.click(), []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editor) return;
    const formData = new FormData();
    formData.append('file', file);
    if (adminPassword) formData.append('password', adminPassword);
    try {
      const res = await fetch('/api/admin/assets', { method: 'POST', body: formData });
      const data = await res.json() as { success?: boolean; url?: string; message?: string };
      if (!res.ok || !data.success || !data.url) {
        throw new Error(data.message || '업로드 실패');
      }
      if (file.type.startsWith('image/')) {
        const alt = prompt('이미지 대체 텍스트(alt) — SEO·접근성', file.name.replace(/\.[^.]+$/, '')) || '';
        editor.chain().focus().setImage({ src: data.url, alt }).run();
      } else if (file.type.startsWith('video/')) {
        editor.chain().focus().setVideo({ src: data.url }).run();
      }
    } catch (err) {
      console.error('Upload Error:', err);
      alert(err instanceof Error ? err.message : '파일 업로드 중 오류가 발생했습니다.');
    }
    e.target.value = '';
  };

  const addYoutubeVideo = useCallback(() => {
    const url = prompt('유튜브 URL을 입력하세요:');
    if (url && editor) editor.commands.setYoutubeVideo({ src: url });
  }, [editor]);

  const setLink = useCallback(() => {
    if (!editor) return;
    const previousUrl = editor.getAttributes('link')?.href || '';
    const url = prompt('URL을 입력하세요:', previousUrl);
    if (url === null) return;
    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  }, [editor]);

  const insertFaqBlock = useCallback(() => {
    if (!editor) return;
    const q = prompt('FAQ 질문 (끝에 ? 권장)', '이 기술이 시장에 미치는 영향은?');
    if (q === null) return;
    const question = q.trim().endsWith('?') ? q.trim() : `${q.trim()}?`;
    const a =
      prompt('FAQ 답변 (2문장 이상)', '핵심 사실과 맥락을 짧게 적어 주세요.') ||
      '답변을 작성해 주세요.';
    editor
      .chain()
      .focus()
      .insertContent(
        `<h2>${question}</h2><p>${a}</p><h2>${question.replace(/\?$/, '')}에 대한 추가 설명은?</h2><p>관련 배경과 한계를 한두 문장으로 보완합니다. FAQ JSON-LD는 질문형 H2 2개 이상일 때 활성화됩니다.</p>`,
      )
      .run();
  }, [editor]);

  const insertHowToBlock = useCallback(() => {
    if (!editor) return;
    const title =
      prompt('HowTo 제목 (예: 금속 3D프린팅 후처리 방법)', '이 공정을 적용하는 방법') ||
      '가이드 방법';
    const heading = /방법|하는\s*법|절차|가이드/i.test(title) ? title : `${title} 방법`;
    editor
      .chain()
      .focus()
      .insertContent(
        `<h2>${heading}</h2><ol><li><strong>준비</strong> — 필요한 재료·장비·안전 수칙을 확인합니다.</li><li><strong>실행</strong> — 핵심 단계를 순서대로 진행합니다.</li><li><strong>점검</strong> — 결과물을 확인하고 품질 기준에 맞는지 검토합니다.</li></ol>`,
      )
      .run();
  }, [editor]);

  const insertCallout = useCallback(() => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertContent(
        `<blockquote><p><strong>에디터 노트</strong> — 독자에게 전달할 핵심 맥락·주의사항을 여기에 적습니다.</p></blockquote>`,
      )
      .run();
  }, [editor]);

  /** 슬래시 입력(`/query`) 제거 후 커맨드 실행 */
  const consumeSlashAndRun = useCallback(
    (fn: (ed: Editor) => void) => {
      if (!editor) return;
      const { $from } = editor.state.selection;
      const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\0');
      const match = textBefore.match(/(?:^|\s)(\/[^\s\n]*)$/);
      if (match) {
        const from = $from.pos - match[1].length;
        editor.chain().focus().deleteRange({ from, to: $from.pos }).run();
      }
      setSlashOpen(false);
      setSlashQuery('');
      fn(editor);
    },
    [editor],
  );

  const slashCommands: SlashCommand[] = useMemo(() => {
    if (!editor) return [];
    return [
      {
        id: 'h2',
        label: '소제목 H2',
        hint: 'SEO/AEO 구조',
        keywords: ['h2', 'heading', '소제목'],
        run: (ed) => ed.chain().focus().toggleHeading({ level: 2 }).run(),
      },
      {
        id: 'h3',
        label: '소제목 H3',
        hint: '세부 구분',
        keywords: ['h3', 'heading'],
        run: (ed) => ed.chain().focus().toggleHeading({ level: 3 }).run(),
      },
      {
        id: 'faq',
        label: 'FAQ 블록',
        hint: '질문형 H2 + 답변',
        keywords: ['faq', '질문', 'aeo'],
        run: () => insertFaqBlock(),
      },
      {
        id: 'howto',
        label: 'HowTo 단계',
        hint: '방법 + 순서 목록',
        keywords: ['howto', '방법', '가이드'],
        run: () => insertHowToBlock(),
      },
      {
        id: 'quote',
        label: '인용 / 콜아웃',
        hint: '강조 박스',
        keywords: ['quote', 'callout', '인용'],
        run: () => insertCallout(),
      },
      {
        id: 'related',
        label: '관련 기사',
        hint: '내부 링크 검색',
        keywords: ['related', 'link', '관련'],
        run: () => setRelatedOpen(true),
      },
      {
        id: 'hr',
        label: '구분선',
        hint: '섹션 분리',
        keywords: ['hr', 'line', '구분'],
        run: (ed) => ed.chain().focus().setHorizontalRule().run(),
      },
      {
        id: 'table',
        label: '표 3×3',
        hint: '스펙 비교용',
        keywords: ['table', '표'],
        run: (ed) => ed.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      },
      {
        id: 'ul',
        label: '불릿 목록',
        hint: 'bullet list',
        keywords: ['ul', 'list', '불릿'],
        run: (ed) => ed.chain().focus().toggleBulletList().run(),
      },
      {
        id: 'ol',
        label: '번호 목록',
        hint: 'ordered list',
        keywords: ['ol', '번호'],
        run: (ed) => ed.chain().focus().toggleOrderedList().run(),
      },
    ];
  }, [editor, insertCallout, insertFaqBlock, insertHowToBlock]);

  const filteredSlash = useMemo(() => {
    const q = slashQuery.toLowerCase().trim();
    if (!q) return slashCommands;
    return slashCommands.filter(
      (c) =>
        c.id.includes(q) ||
        c.label.toLowerCase().includes(q) ||
        c.keywords.some((k) => k.includes(q)),
    );
  }, [slashCommands, slashQuery]);

  useEffect(() => {
    if (slashIndex >= filteredSlash.length) setSlashIndex(0);
  }, [filteredSlash.length, slashIndex]);

  const setImageWidth = useCallback(
    (width: string) => {
      if (!editor) return;
      editor.chain().focus().updateAttributes('image', { width }).run();
    },
    [editor],
  );

  const editImageAlt = useCallback(() => {
    if (!editor || !editor.isActive('image')) return;
    const current = editor.getAttributes('image').alt || '';
    const next = prompt('이미지 alt (SEO·접근성)', current);
    if (next === null) return;
    editor.chain().focus().updateAttributes('image', { alt: next }).run();
  }, [editor]);

  const editImageCaption = useCallback(() => {
    if (!editor || !editor.isActive('image')) return;
    const current = editor.getAttributes('image').caption || '';
    const next = prompt('이미지 캡션', current);
    if (next === null) return;
    editor.chain().focus().updateAttributes('image', { caption: next }).run();
  }, [editor]);

  const runFindNext = useCallback(() => {
    if (!editor || !findQuery.trim()) return;
    const { doc } = editor.state;
    const q = findQuery;
    let found: { from: number; to: number } | null = null;
    const start = editor.state.selection.to;
    doc.descendants((node, pos) => {
      if (found || !node.isText || !node.text) return;
      const idx = node.text.indexOf(q);
      if (idx < 0) return;
      const from = pos + idx;
      const to = from + q.length;
      if (from >= start) {
        found = { from, to };
      }
    });
    if (!found) {
      // wrap from start
      doc.descendants((node, pos) => {
        if (found || !node.isText || !node.text) return;
        const idx = node.text.indexOf(q);
        if (idx >= 0) found = { from: pos + idx, to: pos + idx + q.length };
      });
    }
    if (found) {
      editor.chain().focus().setTextSelection(found).run();
    } else {
      alert('찾을 수 없습니다.');
    }
  }, [editor, findQuery]);

  const runReplaceOne = useCallback(() => {
    if (!editor || !findQuery.trim()) return;
    const { from, to, empty } = editor.state.selection;
    const selected = empty
      ? ''
      : editor.state.doc.textBetween(from, to);
    if (selected === findQuery) {
      editor.chain().focus().insertContentAt({ from, to }, replaceQuery).run();
      runFindNext();
      return;
    }
    runFindNext();
  }, [editor, findQuery, replaceQuery, runFindNext]);

  const runReplaceAll = useCallback(() => {
    if (!editor || !findQuery.trim()) return;
    const ranges: Array<{ from: number; to: number }> = [];
    editor.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return;
      let idx = node.text.indexOf(findQuery);
      while (idx >= 0) {
        ranges.push({ from: pos + idx, to: pos + idx + findQuery.length });
        idx = node.text.indexOf(findQuery, idx + findQuery.length);
      }
    });
    if (ranges.length === 0) {
      alert('바꿀 항목이 없습니다.');
      return;
    }
    let tr = editor.state.tr;
    // 뒤에서부터 치환해 오프셋 붕괴 방지
    for (let i = ranges.length - 1; i >= 0; i -= 1) {
      const r = ranges[i];
      tr = tr.insertText(replaceQuery, r.from, r.to);
    }
    editor.view.dispatch(tr);
    alert(`${ranges.length}건 바꿨습니다.`);
  }, [editor, findQuery, replaceQuery]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindOpen(true);
      }
      if (!slashOpen) return;
      if (e.key === 'Escape') {
        setSlashOpen(false);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((i) => Math.min(filteredSlash.length - 1, i + 1));
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex((i) => Math.max(0, i - 1));
      }
      if (e.key === 'Enter' && filteredSlash[slashIndex]) {
        e.preventDefault();
        consumeSlashAndRun(filteredSlash[slashIndex].run);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slashOpen, filteredSlash, slashIndex, consumeSlashAndRun]);

  const searchRelated = useCallback(async () => {
    setRelatedLoading(true);
    try {
      const params = new URLSearchParams();
      if (adminPassword) params.set('password', adminPassword);
      params.set('status', 'published');
      params.set('limit', '10');
      if (relatedQ.trim()) params.set('q', relatedQ.trim());
      const res = await fetch(`/api/admin/articles?${params.toString()}`);
      const data = (await res.json()) as {
        success?: boolean;
        articles?: Array<{ id: number; title: string; slug: string }>;
      };
      setRelatedHits(data.articles || []);
    } catch {
      setRelatedHits([]);
    } finally {
      setRelatedLoading(false);
    }
  }, [adminPassword, relatedQ]);

  useEffect(() => {
    if (!relatedOpen) return;
    const t = setTimeout(() => void searchRelated(), 200);
    return () => clearTimeout(t);
  }, [relatedOpen, relatedQ, searchRelated]);

  const stats = useMemo(
    () => buildEditorStats(editor?.getHTML() || htmlContent, selectedPlain),
    [editor, htmlContent, selectedPlain],
  );

  if (!editor) return null;

  return (
    <div className="border rounded-[2.5rem] overflow-hidden bg-white shadow-2xl transition-all duration-700 hover:shadow-primary/5">
      <div className="bg-muted px-8 py-6 border-b flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-6">
          <ToolbarButton onClick={addImage} icon={<ImageIcon className="w-6 h-6" />} label="사진" />
          <ToolbarButton onClick={addVideo} icon={<VideoIcon className="w-6 h-6" />} label="동영상" />
          <ToolbarButton onClick={addYoutubeVideo} icon={<VideoIcon className="w-6 h-6 text-red-500" />} label="유튜브" />
          <div className="h-10 w-px bg-gray-200 mx-2" />
          <ToolbarButton onClick={() => editor.chain().focus().toggleBlockquote().run()} icon={<Quote className="w-6 h-6" />} label="인용구" active={editor.isActive('blockquote')} />
          <ToolbarButton onClick={() => editor.chain().focus().setHorizontalRule().run()} icon={<Minus className="w-6 h-6" />} label="구분선" />
          <ToolbarButton onClick={setLink} icon={<LinkIcon className="w-6 h-6" />} label="링크" active={editor.isActive('link')} />
          <ToolbarButton onClick={insertFaqBlock} icon={<CircleHelp className="w-6 h-6" />} label="FAQ" />
          <ToolbarButton onClick={insertHowToBlock} icon={<ListOrdered className="w-6 h-6" />} label="HowTo" />
          <ToolbarButton
            onClick={() => setRelatedOpen(true)}
            icon={<Link2 className="w-6 h-6" />}
            label="관련"
          />
          <ToolbarButton onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} icon={<TableIcon className="w-6 h-6" />} label="표" active={editor.isActive('table')} />
          <ToolbarButton
            onClick={() => {
              editor.chain().focus().insertContent('/').run();
              setSlashOpen(true);
              setSlashQuery('');
            }}
            icon={<Slash className="w-6 h-6" />}
            label="슬래시"
          />
          <ToolbarButton onClick={() => setFindOpen((v) => !v)} icon={<Replace className="w-6 h-6" />} label="찾기" active={findOpen} />
          <ToolbarButton onClick={() => setIsHtmlMode(!isHtmlMode)} icon={<Code className="w-6 h-6" />} label="HTML" active={isHtmlMode} />
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => editor.chain().focus().undo().run()} className="p-3 hover:bg-white rounded-2xl transition-all"><Undo className="w-5 h-5 text-gray-500" /></button>
          <button type="button" onClick={() => editor.chain().focus().redo().run()} className="p-3 hover:bg-white rounded-2xl transition-all"><Redo className="w-5 h-5 text-gray-500" /></button>
        </div>
      </div>

      {editor.isActive('table') && (
        <div className="px-6 py-2.5 border-b bg-sky-50/70 flex flex-wrap items-center gap-1.5">
          <span className="text-[9px] font-black uppercase tracking-widest text-sky-800 mr-1">표 편집</span>
          <button type="button" onClick={() => editor.chain().focus().addColumnBefore().run()} className="px-2 py-1 rounded-lg border bg-white text-[9px] font-black hover:border-sky-400">열←</button>
          <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()} className="px-2 py-1 rounded-lg border bg-white text-[9px] font-black hover:border-sky-400">열→</button>
          <button type="button" onClick={() => editor.chain().focus().deleteColumn().run()} className="px-2 py-1 rounded-lg border bg-white text-[9px] font-black text-red-600 hover:border-red-300">열삭제</button>
          <span className="w-px h-4 bg-sky-200 mx-0.5" />
          <button type="button" onClick={() => editor.chain().focus().addRowBefore().run()} className="px-2 py-1 rounded-lg border bg-white text-[9px] font-black hover:border-sky-400">행↑</button>
          <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()} className="px-2 py-1 rounded-lg border bg-white text-[9px] font-black hover:border-sky-400">행↓</button>
          <button type="button" onClick={() => editor.chain().focus().deleteRow().run()} className="px-2 py-1 rounded-lg border bg-white text-[9px] font-black text-red-600 hover:border-red-300">행삭제</button>
          <span className="w-px h-4 bg-sky-200 mx-0.5" />
          <button type="button" onClick={() => editor.chain().focus().toggleHeaderRow().run()} className="px-2 py-1 rounded-lg border bg-white text-[9px] font-black hover:border-sky-400">헤더행</button>
          <button type="button" onClick={() => editor.chain().focus().mergeCells().run()} className="px-2 py-1 rounded-lg border bg-white text-[9px] font-black hover:border-sky-400">병합</button>
          <button type="button" onClick={() => editor.chain().focus().splitCell().run()} className="px-2 py-1 rounded-lg border bg-white text-[9px] font-black hover:border-sky-400">분할</button>
          <button type="button" onClick={() => editor.chain().focus().deleteTable().run()} className="ml-auto px-2 py-1 rounded-lg border border-red-200 bg-white text-[9px] font-black text-red-600 hover:bg-red-50">표 삭제</button>
        </div>
      )}

      <div className="bg-white px-8 py-4 border-b flex items-center gap-4 sticky top-0 z-10 backdrop-blur-md bg-white/80">
        <div className="flex items-center bg-gray-50 rounded-2xl p-1 gap-1">
          <FormatButton onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} active={editor.isActive('heading', { level: 1 })} label="T1" />
          <FormatButton onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })} label="T2" />
          <FormatButton onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} active={editor.isActive('heading', { level: 3 })} label="T3" />
        </div>
        <div className="h-6 w-px bg-gray-200" />
        <div className="flex items-center gap-1">
          <IconButton onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} icon={<Bold className="w-4 h-4" />} />
          <IconButton onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} icon={<Italic className="w-4 h-4" />} />
          <IconButton onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive('underline')} icon={<UnderlineIcon className="w-4 h-4" />} />
          <IconButton onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive('strike')} icon={<Strikethrough className="w-4 h-4" />} />
        </div>
        <div className="h-6 w-px bg-gray-200" />
        <div className="flex items-center gap-1">
          <IconButton onClick={() => editor.chain().focus().setTextAlign('left').run()} active={editor.isActive({ textAlign: 'left' })} icon={<AlignLeft className="w-4 h-4" />} />
          <IconButton onClick={() => editor.chain().focus().setTextAlign('center').run()} active={editor.isActive({ textAlign: 'center' })} icon={<AlignCenter className="w-4 h-4" />} />
          <IconButton onClick={() => editor.chain().focus().setTextAlign('right').run()} active={editor.isActive({ textAlign: 'right' })} icon={<AlignRight className="w-4 h-4" />} />
        </div>
        <div className="h-6 w-px bg-gray-200" />
        <div className="flex items-center gap-1">
          <IconButton onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')} icon={<List className="w-4 h-4" />} />
          <IconButton onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')} icon={<ListOrdered className="w-4 h-4" />} />
          <IconButton onClick={() => editor.chain().focus().toggleHighlight().run()} active={editor.isActive('highlight')} icon={<Highlighter className="w-4 h-4" />} />
        </div>
        <div className="ml-auto text-[9px] font-bold text-muted-foreground hidden lg:block">
          `/` 삽입 · Ctrl+F 찾기
        </div>
      </div>

      {findOpen && (
        <div className="px-6 py-3 border-b bg-amber-50/60 flex flex-col md:flex-row gap-2 md:items-center">
          <div className="flex items-center gap-2 flex-1">
            <Search className="w-4 h-4 text-muted-foreground" />
            <input
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') runFindNext();
              }}
              placeholder="찾을 내용"
              className="flex-1 rounded-xl border px-3 py-2 text-xs font-bold bg-white outline-none focus:ring-2 focus:ring-primary"
            />
            <input
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              placeholder="바꿀 내용"
              className="flex-1 rounded-xl border px-3 py-2 text-xs font-bold bg-white outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div className="flex gap-1.5">
            <button type="button" onClick={runFindNext} className="px-3 py-2 rounded-xl bg-white border text-[10px] font-black">다음</button>
            <button type="button" onClick={runReplaceOne} className="px-3 py-2 rounded-xl bg-white border text-[10px] font-black">바꾸기</button>
            <button type="button" onClick={runReplaceAll} className="px-3 py-2 rounded-xl bg-primary text-white text-[10px] font-black">모두</button>
            <button type="button" onClick={() => setFindOpen(false)} className="px-3 py-2 rounded-xl border text-[10px] font-black">닫기</button>
          </div>
        </div>
      )}

      <div className="relative">
        {slashOpen && filteredSlash.length > 0 && (
          <div className="absolute left-6 md:left-12 top-4 z-30 w-[min(100%-2rem,320px)] rounded-2xl border bg-white shadow-2xl overflow-hidden">
            <div className="px-3 py-2 border-b text-[9px] font-black uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
              <Slash className="w-3 h-3" />
              Slash /{slashQuery}
            </div>
            <ul className="max-h-64 overflow-y-auto py-1">
              {filteredSlash.map((cmd, i) => (
                <li key={cmd.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      consumeSlashAndRun(cmd.run);
                    }}
                    className={`w-full text-left px-3 py-2.5 flex items-start gap-2 ${
                      i === slashIndex ? 'bg-primary/10' : 'hover:bg-muted/50'
                    }`}
                  >
                    <span className="text-xs font-black min-w-0">{cmd.label}</span>
                    <span className="text-[10px] text-muted-foreground ml-auto shrink-0">{cmd.hint}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {isHtmlMode && (
          <textarea
            className="absolute inset-0 z-20 w-full h-full p-10 font-mono text-sm bg-gray-900 text-green-400 focus:outline-none resize-none"
            value={htmlContent}
            onChange={(e) => {
              setHtmlContent(e.target.value);
              editor.commands.setContent(e.target.value);
            }}
          />
        )}
        {editor && (
          <BubbleMenu
            editor={editor}
            shouldShow={({ editor }: any) => editor.isActive('table')}
          >
            <div className="bg-white border shadow-2xl rounded-2xl flex flex-wrap items-center p-2 gap-1 backdrop-blur-xl bg-white/95 max-w-[460px]">
              <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()} className="px-2 py-1.5 rounded-xl text-[9px] font-black hover:bg-sky-50">+열</button>
              <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()} className="px-2 py-1.5 rounded-xl text-[9px] font-black hover:bg-sky-50">+행</button>
              <button type="button" onClick={() => editor.chain().focus().deleteColumn().run()} className="px-2 py-1.5 rounded-xl text-[9px] font-black text-red-600 hover:bg-red-50">-열</button>
              <button type="button" onClick={() => editor.chain().focus().deleteRow().run()} className="px-2 py-1.5 rounded-xl text-[9px] font-black text-red-600 hover:bg-red-50">-행</button>
              <div className="w-px h-5 bg-gray-200 mx-0.5" />
              <button type="button" onClick={() => editor.chain().focus().toggleHeaderRow().run()} className="px-2 py-1.5 rounded-xl text-[9px] font-black hover:bg-sky-50">헤더</button>
              <button type="button" onClick={() => editor.chain().focus().mergeCells().run()} className="px-2 py-1.5 rounded-xl text-[9px] font-black hover:bg-sky-50">병합</button>
              <button type="button" onClick={() => editor.chain().focus().deleteTable().run()} className="p-2 hover:bg-red-50 rounded-xl text-red-500" title="표 삭제"><Trash2 className="w-4 h-4" /></button>
            </div>
          </BubbleMenu>
        )}
        {editor && (
          <BubbleMenu 
            editor={editor} 
            shouldShow={({ editor }: any) => editor.isActive('image') || editor.isActive('video')}
          >
            <div className="bg-white border shadow-2xl rounded-2xl flex flex-wrap items-center p-2 gap-1 backdrop-blur-xl bg-white/95 max-w-[420px]">
              <button type="button" onClick={() => editor.chain().focus().setTextAlign('left').run()} className={`p-2.5 rounded-xl transition-all ${editor.isActive({ textAlign: 'left' }) ? 'bg-primary text-white shadow-lg' : 'hover:bg-gray-100 text-gray-500'}`}><AlignLeft className="w-4 h-4" /></button>
              <button type="button" onClick={() => editor.chain().focus().setTextAlign('center').run()} className={`p-2.5 rounded-xl transition-all ${editor.isActive({ textAlign: 'center' }) ? 'bg-primary text-white shadow-lg' : 'hover:bg-gray-100 text-gray-500'}`}><AlignCenter className="w-4 h-4" /></button>
              <button type="button" onClick={() => editor.chain().focus().setTextAlign('right').run()} className={`p-2.5 rounded-xl transition-all ${editor.isActive({ textAlign: 'right' }) ? 'bg-primary text-white shadow-lg' : 'hover:bg-gray-100 text-gray-500'}`}><AlignRight className="w-4 h-4" /></button>
              {editor.isActive('image') && (
                <>
                  <div className="w-px h-5 bg-gray-200 mx-0.5" />
                  <button type="button" onClick={editImageAlt} className="px-2.5 py-2 rounded-xl text-[9px] font-black hover:bg-gray-100" title="alt 편집">ALT</button>
                  <button type="button" onClick={editImageCaption} className="px-2.5 py-2 rounded-xl text-[9px] font-black hover:bg-gray-100" title="캡션">CAP</button>
                  <button type="button" onClick={() => setImageWidth('40%')} className="px-2 py-2 rounded-xl text-[9px] font-black hover:bg-gray-100">S</button>
                  <button type="button" onClick={() => setImageWidth('70%')} className="px-2 py-2 rounded-xl text-[9px] font-black hover:bg-gray-100">M</button>
                  <button type="button" onClick={() => setImageWidth('100%')} className="px-2 py-2 rounded-xl text-[9px] font-black hover:bg-gray-100">L</button>
                </>
              )}
              <div className="w-px h-5 bg-gray-200 mx-0.5" />
              <button type="button" onClick={() => editor.chain().focus().deleteSelection().run()} className="p-2.5 hover:bg-red-50 rounded-xl transition-all text-red-500"><Trash2 className="w-4 h-4" /></button>
            </div>
          </BubbleMenu>
        )}
        {editor && (
          <BubbleMenu
            editor={editor}
            shouldShow={({ editor, state }: any) => {
              if (editor.isActive('image') || editor.isActive('video') || editor.isActive('table')) {
                return false;
              }
              const { empty, from, to } = state.selection;
              if (empty || to - from < 2) return false;
              return true;
            }}
          >
            <div className="bg-zinc-900 text-white border border-white/10 shadow-2xl rounded-2xl flex items-center p-1.5 gap-1">
              <button
                type="button"
                disabled={!!inlineBusy}
                onClick={() => void runInlineAssist('rewrite')}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-white/10 disabled:opacity-50"
                title="선택 문장 다듬기"
              >
                {inlineBusy === 'rewrite' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                다듬기
              </button>
              <button
                type="button"
                disabled={!!inlineBusy}
                onClick={() => void runInlineAssist('expand')}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-white/10 disabled:opacity-50"
                title="선택 구간 확장"
              >
                {inlineBusy === 'expand' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Expand className="w-3.5 h-3.5" />}
                확장
              </button>
              <button
                type="button"
                disabled={!!inlineBusy}
                onClick={() => void runInlineAssist('shorten')}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-white/10 disabled:opacity-50"
                title="선택 구간 압축"
              >
                {inlineBusy === 'shorten' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Minimize2 className="w-3.5 h-3.5" />}
                압축
              </button>
            </div>
          </BubbleMenu>
        )}
        <div className="p-6 md:p-12 min-h-[520px] prose prose-lg prose-zinc max-w-none min-w-0 overflow-x-hidden focus:outline-none bg-gray-50/10 [&_img]:max-w-full [&_img]:h-auto [&_img]:w-auto [&_video]:max-w-full">
          <EditorContent editor={editor} className="min-h-[420px] outline-none" />
        </div>
      </div>

      <div className="px-5 md:px-8 py-3 border-t bg-muted/40 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-bold text-muted-foreground">
        <span>{stats.chars.toLocaleString()}자</span>
        <span>·</span>
        <span>약 {stats.readingMinutes}분</span>
        <span>·</span>
        <span>H2 {stats.h2}</span>
        {stats.selected > 0 ? (
          <>
            <span>·</span>
            <span className="text-primary">선택 {stats.selected}자</span>
          </>
        ) : null}
        {stats.imagesMissingAlt > 0 ? (
          <>
            <span>·</span>
            <span className="text-amber-600">alt 없음 {stats.imagesMissingAlt}</span>
          </>
        ) : null}
        <span className="ml-auto opacity-70">스마트 에디터 · `/` 블록 삽입</span>
      </div>

      <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleFileChange} />
      <input type="file" ref={videoInputRef} className="hidden" accept="video/*" onChange={handleFileChange} />

      {relatedOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white border shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black tracking-tight">관련 기사 링크 삽입</h3>
              <button
                type="button"
                onClick={() => setRelatedOpen(false)}
                className="text-xs font-bold text-muted-foreground hover:text-foreground"
              >
                닫기
              </button>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/50" />
              <input
                value={relatedQ}
                onChange={(e) => setRelatedQ(e.target.value)}
                placeholder="공개 기사 검색…"
                className="w-full pl-10 pr-3 py-3 rounded-2xl border text-sm font-bold outline-none focus:ring-2 focus:ring-primary"
                autoFocus
              />
            </div>
            <div className="max-h-64 overflow-y-auto space-y-2">
              {relatedLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                </div>
              ) : (
                relatedHits.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => {
                      editor
                        .chain()
                        .focus()
                        .insertContent(
                          `<p><a href="/articles/${item.slug}" rel="noopener noreferrer">${item.title}</a></p>`,
                        )
                        .run();
                      setRelatedOpen(false);
                    }}
                    className="w-full text-left p-3 rounded-2xl border hover:border-primary hover:bg-primary/5 transition-colors"
                  >
                    <p className="text-xs font-bold line-clamp-2">{item.title}</p>
                    <p className="text-[10px] text-muted-foreground mt-1">{item.slug}</p>
                  </button>
                ))
              )}
              {!relatedLoading && relatedHits.length === 0 && (
                <p className="text-xs text-muted-foreground text-center py-6">검색 결과 없음</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ToolbarButton({ onClick, icon, label, active = false }: { onClick: () => void, icon: React.ReactNode, label: string, active?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`flex flex-col items-center gap-1.5 transition-all group ${active ? 'text-primary scale-110' : 'text-gray-600 hover:text-primary hover:scale-110'}`}>
      <div className={`p-4 rounded-[1.25rem] transition-all shadow-sm ${active ? 'bg-primary text-white shadow-primary/30' : 'bg-white group-hover:bg-primary/5'}`}>{icon}</div>
      <span className="text-[10px] font-black uppercase tracking-widest opacity-60 group-hover:opacity-100">{label}</span>
    </button>
  );
}

function FormatButton({ onClick, active, label }: { onClick: () => void, active: boolean, label: string }) {
  return (
    <button type="button" onClick={onClick} className={`w-10 h-10 rounded-xl text-xs font-black transition-all ${active ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'bg-transparent text-gray-500 hover:bg-white hover:text-primary'}`}>{label}</button>
  );
}

function IconButton({ onClick, active, icon }: { onClick: () => void, active: boolean, icon: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`p-2.5 rounded-xl transition-all ${active ? 'bg-primary/10 text-primary shadow-sm ring-1 ring-primary/20' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800'}`}>{icon}</button>
  );
}
