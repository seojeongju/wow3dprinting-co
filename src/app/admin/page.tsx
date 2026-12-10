'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { 
  ExternalLink, 
  Edit3, 
  Layers, 
  ArrowRight,
  Trash2,
  Image as ImageIcon,
  UploadCloud,
  X,
  Loader2,
  Search,
  Tags
} from 'lucide-react';
import { autoExcerptFromContent, ensureHtmlContent, toSeoSlug } from '@/lib/content-format';
import {
  formatChecklistBlockMessage,
  getBlockingChecklistFailures,
} from '@/lib/article-checklist';
import {
  articleStatusBadgeClass,
  articleStatusLabel,
  canPublishRole,
  type ArticleStatus,
} from '@/lib/article-status';
import type { StaffRole } from '@/lib/admin-auth';

const TiptapEditor = dynamic(() => import('@/components/TiptapEditor'), { 
  ssr: false,
  loading: () => <div className="h-[600px] w-full bg-muted animate-pulse rounded-[2.5rem] flex items-center justify-center text-muted-foreground font-bold">에디터를 불러오는 중...</div>
});

const AiToolbox = dynamic(() => import('@/components/AiToolbox'), { 
  ssr: false,
  loading: () => <div className="h-[200px] w-full bg-primary/5 animate-pulse rounded-3xl" />
});

const DocumentUploader = dynamic(() => import('@/components/DocumentUploader'), { 
  ssr: false,
  loading: () => <div className="h-[80px] w-full bg-primary/5 animate-pulse rounded-2xl" />
});

const ArticlePreviewPanel = dynamic(() => import('@/components/ArticlePreviewPanel'), {
  ssr: false,
  loading: () => <div className="h-[280px] w-full bg-muted animate-pulse rounded-2xl" />,
});

const ArticleVersionsPanel = dynamic(() => import('@/components/ArticleVersionsPanel'), {
  ssr: false,
  loading: () => <div className="h-[120px] w-full bg-muted animate-pulse rounded-2xl" />,
});

const ArticleChecklistPanel = dynamic(() => import('@/components/ArticleChecklistPanel'), {
  ssr: false,
  loading: () => <div className="h-[160px] w-full bg-muted animate-pulse rounded-2xl" />,
});

const RelatedArticlesPanel = dynamic(() => import('@/components/RelatedArticlesPanel'), {
  ssr: false,
  loading: () => <div className="h-[160px] w-full bg-muted animate-pulse rounded-2xl" />,
});

const ADMIN_DRAFT_KEY = 'wow3d-admin-local-draft-v1';

function toDatetimeLocalValue(value?: string | Date | null) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface Category {
  id: number;
  name: string;
  slug?: string;
}

export default function AdminPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [articles, setArticles] = useState<any[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeTab, setActiveTab] = useState<'all' | 'draft' | 'review'>('all');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [clearThumbnail, setClearThumbnail] = useState(false);
  const [selectionText, setSelectionText] = useState('');
  const [rightTab, setRightTab] = useState<'ai' | 'docs' | 'preview' | 'versions' | 'check' | 'links'>('ai');
  const [listLoading, setListLoading] = useState(false);
  const [autosaveLabel, setAutosaveLabel] = useState('');
  const [localDraftBanner, setLocalDraftBanner] = useState<{
    savedAt: number;
    editingId: number | null;
    payload: Record<string, string>;
  } | null>(null);
  const [staffRole, setStaffRole] = useState<StaffRole | null>(null);
  const [staffName, setStaffName] = useState('');
  
  // 서버 페이지네이션
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalArticles, setTotalArticles] = useState(0);
  const itemsPerPage = 20;

  // 필터링 상태
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [formData, setFormData] = useState({
    title: '',
    slug: '',
    content: '',
    status: 'draft',
    password: '',
    thumbnailKey: '',
    categoryId: '',
    excerpt: '',
    seoKeywords: '',
    scheduledAt: '',
    reviewNote: '',
  });

  // 수정용 기사 데이터 로드 (목록은 본문 제외 → 단건 API로 본문 조회)
  const handleLoadForEdit = async (item: { id: number }) => {
    try {
      const params = formData.password ? `?password=${encodeURIComponent(formData.password)}` : '';
      const res = await fetch(`/api/admin/articles/${item.id}${params}`);
      const data = (await res.json()) as { success?: boolean; article?: any; message?: string };
      if (!res.ok || !data.success || !data.article) {
        throw new Error(data.message || '기사 로드 실패');
      }
      const full = data.article;
      setEditingId(full.id);
      setClearThumbnail(false);
      setFormData({
        title: full.title,
        slug: full.slug,
        content: full.content,
        status: full.status || 'draft',
        password: formData.password,
        thumbnailKey: full.thumbnailKey || '',
        categoryId: full.categoryId ? String(full.categoryId) : '',
        excerpt: full.excerpt || '',
        seoKeywords: full.seoKeywords || '',
        scheduledAt: toDatetimeLocalValue(full.scheduledAt),
        reviewNote: full.reviewNote || '',
      });
      setThumbnailPreview(
        full.thumbnailKey
          ? full.thumbnailKey.startsWith('http') || full.thumbnailKey.startsWith('//')
            ? full.thumbnailKey
            : `/api/assets/${full.thumbnailKey}`
          : null,
      );
      setPublishToTimes(full.targetSites === 'times' || full.targetSites === 'both');
      setPublishToWow3d(full.targetSites === 'wow3d' || full.targetSites === 'both');
      setRightTab('check');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      alert(err instanceof Error ? err.message : '기사 로드 오류');
    }
  };

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300);
    return () => clearTimeout(t);
  }, [searchTerm]);

  // 탭·검색·날짜 변경 시 1페이지로
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, debouncedSearch, startDate, endDate]);

  // 수정 취소
  const handleCancelEdit = () => {
    setEditingId(null);
    setClearThumbnail(false);
    setFormData({
      title: '',
      slug: '',
      content: '',
      status: 'draft',
      password: formData.password,
      thumbnailKey: '',
      categoryId: '',
      excerpt: '',
      seoKeywords: '',
      scheduledAt: '',
      reviewNote: '',
    });
    setThumbnailFile(null);
    setThumbnailPreview(null);
    setRightTab('ai');
  };

  const fetchCategories = useCallback(async () => {
    try {
      const res = await fetch('/api/categories');
      if (!res.ok) return;
      const data = (await res.json()) as { success?: boolean; categories?: Category[] };
      if (data.success && data.categories) setCategories(data.categories);
    } catch (err) {
      console.error('Fetch categories error:', err);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/admin/auth');
        const data = (await res.json()) as {
          success?: boolean;
          user?: { role?: StaffRole; name?: string };
        };
        if (res.ok && data.success && data.user?.role) {
          setStaffRole(data.user.role);
          setStaffName(data.user.name || '');
        } else {
          setStaffRole(null);
          setStaffName('');
        }
      } catch {
        setStaffRole(null);
      }
    })();
  }, []);

  // 마스터 비밀번호 입력이 있으면 UI상 공개 권한으로 취급
  const canPublish = canPublishRole(staffRole) || Boolean(formData.password.trim());

  // 기사 목록 — 서버 검색·페이지네이션 (본문 미포함)
  const fetchArticles = useCallback(async () => {
    setListLoading(true);
    try {
      const params = new URLSearchParams();
      if (formData.password) params.set('password', formData.password);
      params.set('page', String(currentPage));
      params.set('limit', String(itemsPerPage));
      params.set(
        'status',
        activeTab === 'draft' ? 'queue' : activeTab === 'review' ? 'review' : 'all',
      );
      if (debouncedSearch) params.set('q', debouncedSearch);
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);

      const res = await fetch(`/api/admin/articles?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as {
          success?: boolean;
          articles?: any[];
          pagination?: { total?: number; totalPages?: number; page?: number };
        };
        if (data.success) {
          setArticles(data.articles || []);
          setTotalArticles(data.pagination?.total || 0);
          setTotalPages(data.pagination?.totalPages || 1);
        }
      }
    } catch (err) {
      console.error('Fetch articles error:', err);
    } finally {
      setListLoading(false);
    }
  }, [formData.password, currentPage, activeTab, debouncedSearch, startDate, endDate]);

  // 기사 삭제 처리
  const handleDelete = async (id: number) => {
    if (!confirm('정말로 이 기사를 영구 삭제하시겠습니까? 관련 이미지 자산도 함께 삭제됩니다.')) return;
    
    try {
      const params = new URLSearchParams();
      params.append('id', id.toString());
      if (formData.password) params.append('password', formData.password);
      
      const res = await fetch(`/api/admin/articles?${params.toString()}`, {
        method: 'DELETE',
      });
      
      const data = await res.json() as any;
      if (res.ok && data.success) {
        alert('기사가 성공적으로 삭제되었습니다.');
        fetchArticles();
      } else {
        alert(`삭제 실패: ${data.message || '알 수 없는 오류'}`);
      }
    } catch (err) {
      console.error('Delete error:', err);
      alert('서버와 통신 중 오류가 발생했습니다.');
    }
  };

  useEffect(() => {
    void fetchArticles();
  }, [fetchArticles]);

  // 게시 대상 사이트 선택 (기본값: 두 사이트 모두)
  const [publishToTimes, setPublishToTimes] = useState(true);  // 3D프린팅타임즈
  const [publishToWow3d, setPublishToWow3d] = useState(true);  // 와우3D프린팅타임즈

  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string | null>(null);

  // 로컬 자동저장 복원 배너
  useEffect(() => {
    try {
      const raw = localStorage.getItem(ADMIN_DRAFT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        savedAt?: number;
        editingId?: number | null;
        form?: Record<string, string>;
      };
      if (!parsed.form || !parsed.savedAt) return;
      if (Date.now() - parsed.savedAt > 1000 * 60 * 60 * 48) return; // 48h
      if (!(parsed.form.title || parsed.form.content)) return;
      setLocalDraftBanner({
        savedAt: parsed.savedAt,
        editingId: parsed.editingId ?? null,
        payload: parsed.form,
      });
    } catch {
      /* ignore */
    }
  }, []);

  // 로컬 자동저장 (8초)
  useEffect(() => {
    const timer = setInterval(() => {
      try {
        const { password: _pw, ...rest } = formData;
        if (!rest.title && !rest.content) return;
        localStorage.setItem(
          ADMIN_DRAFT_KEY,
          JSON.stringify({
            savedAt: Date.now(),
            editingId,
            form: rest,
          }),
        );
        setAutosaveLabel(`로컬 저장 ${new Date().toLocaleTimeString('ko-KR')}`);
      } catch {
        /* ignore */
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [formData, editingId]);

  // 서버 자동저장 — 기존 draft만, 버전 스냅샷 생략
  useEffect(() => {
    if (!editingId || formData.status !== 'draft') return;
    if (!formData.title.trim() || !formData.content.trim()) return;

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const data = new FormData();
          data.append('id', String(editingId));
          data.append('title', formData.title);
          data.append('slug', formData.slug || toSeoSlug(formData.title) || `draft-${editingId}`);
          data.append('content', ensureHtmlContent(formData.content));
          data.append('status', 'draft');
          data.append('password', formData.password);
          data.append('excerpt', formData.excerpt || autoExcerptFromContent(formData.content));
          data.append('seoKeywords', formData.seoKeywords);
          if (formData.categoryId) data.append('categoryId', formData.categoryId);
          data.append(
            'targetSites',
            publishToTimes && publishToWow3d
              ? 'both'
              : publishToTimes
                ? 'times'
                : publishToWow3d
                  ? 'wow3d'
                  : 'both',
          );
          data.append('autosave', '1');
          data.append('skipVersion', '1');
          const res = await fetch('/api/admin/articles', { method: 'PUT', body: data });
          if (res.ok) {
            setAutosaveLabel(`서버 초안 저장 ${new Date().toLocaleTimeString('ko-KR')}`);
          }
        } catch {
          /* ignore */
        }
      })();
    }, 45000);

    return () => clearTimeout(timer);
  }, [
    editingId,
    formData.title,
    formData.slug,
    formData.content,
    formData.status,
    formData.password,
    formData.excerpt,
    formData.seoKeywords,
    formData.categoryId,
    publishToTimes,
    publishToWow3d,
  ]);

  const handleClearThumbnail = () => {
    setThumbnailFile(null);
    setThumbnailPreview(null);
    setClearThumbnail(true);
    setFormData(prev => ({ ...prev, thumbnailKey: '' }));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'title' && !prev.slug) {
        next.slug = toSeoSlug(value) || prev.slug;
      }
      return next;
    });
  };

  // 에디터 내용 동기화
  const handleEditorChange = (html: string) => {
    setFormData(prev => ({ ...prev, content: html }));
  };

  // 이미지 자동 최적화 (16:9 크롭 + 리사이징)
  const processImage = async (file: File): Promise<File> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target?.result as string;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(file);
            return;
          }

          // 원본 비율 유지 + 가로 최대 1600px (센터 크롭 없음 → 삽입 그래픽 잘림 방지)
          const maxWidth = 1600;
          const scale = Math.min(1, maxWidth / img.width);
          const outputWidth = Math.round(img.width * scale);
          const outputHeight = Math.round(img.height * scale);

          canvas.width = outputWidth;
          canvas.height = outputHeight;

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, outputWidth, outputHeight);

          // WebP 변환
          canvas.toBlob((blob) => {
            if (blob) {
              const newFile = new File([blob], file.name.replace(/\.[^/.]+$/, "") + ".webp", {
                type: 'image/webp',
                lastModified: Date.now(),
              });
              resolve(newFile);
            } else {
              resolve(file);
            }
          }, 'image/webp', 0.85); // 85% 품질로 압축
        };
        img.onerror = () => resolve(file);
      };
      reader.onerror = () => resolve(file);
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setIsProcessingImage(true);
      try {
        const processedFile = await processImage(file);
        setThumbnailFile(processedFile);
        setThumbnailPreview(URL.createObjectURL(processedFile));
        setFormData(prev => ({ ...prev, thumbnailKey: '' }));
      } catch (err) {
        console.error('Image processing error:', err);
        // 오류 시 원본 그대로 사용 시도
        setThumbnailFile(file);
        setThumbnailPreview(URL.createObjectURL(file));
      } finally {
        setIsProcessingImage(false);
      }
    }
  };

  const persistArticle = async (overrides?: {
    status?: ArticleStatus;
    reviewNote?: string;
    scheduledAt?: string;
    /** true면 저장 후 폼을 유지 (임시저장용) */
    keepEditing?: boolean;
  }) => {
    setError('');
    setSuccess('');
    setSubmitting(true);

    const nextStatus = overrides?.status || (formData.status as ArticleStatus);
    const nextReviewNote =
      overrides?.reviewNote !== undefined ? overrides.reviewNote : formData.reviewNote;
    const nextScheduledAt = overrides?.scheduledAt ?? formData.scheduledAt;
    const keepEditing = Boolean(overrides?.keepEditing);

    try {
      if (
        !canPublish &&
        (nextStatus === 'published' || nextStatus === 'scheduled') &&
        nextStatus !== formData.status
      ) {
        setError('편집자는 공개·예약을 할 수 없습니다. 검토 요청을 사용하세요.');
        setSubmitting(false);
        return false;
      }

      if (!publishToTimes && !publishToWow3d) {
        setError('게시 대상 사이트를 하나 이상 선택하세요.');
        setSubmitting(false);
        return false;
      }

      if (nextStatus === 'published' || nextStatus === 'scheduled') {
        const failures = getBlockingChecklistFailures({
          title: formData.title,
          excerpt: formData.excerpt,
          keywords: formData.seoKeywords,
          content: formData.content,
        });
        if (failures.length > 0) {
          setError(formatChecklistBlockMessage(failures));
          setRightTab('check');
          setSubmitting(false);
          return false;
        }
      }

      const data = new FormData();
      if (editingId) {
        data.append('id', editingId.toString());
      }

      data.append('title', formData.title);
      data.append('slug', formData.slug || toSeoSlug(formData.title) || `article-${Date.now()}`);
      data.append('content', ensureHtmlContent(formData.content));
      data.append('status', nextStatus);
      data.append('password', formData.password);
      data.append('excerpt', formData.excerpt || autoExcerptFromContent(formData.content));
      data.append('seoKeywords', formData.seoKeywords);
      data.append('reviewNote', nextReviewNote || '');
      if (formData.categoryId) data.append('categoryId', formData.categoryId);
      if (nextStatus === 'scheduled' && nextScheduledAt) {
        data.append('scheduledAt', new Date(nextScheduledAt).toISOString());
      }

      let targetSites = 'both';
      if (publishToTimes && !publishToWow3d) targetSites = 'times';
      if (!publishToTimes && publishToWow3d) targetSites = 'wow3d';
      data.append('targetSites', targetSites);

      if (thumbnailFile) {
        data.append('thumbnail', thumbnailFile);
      }
      if (clearThumbnail && !thumbnailFile) {
        data.append('clearThumbnail', '1');
      }

      const res = await fetch('/api/admin/articles', {
        method: editingId ? 'PUT' : 'POST',
        body: data,
      });

      const result = (await res.json()) as { success?: boolean; message?: string };

      if (res.ok && result.success) {
        setSuccess(result.message || (editingId ? '수정되었습니다.' : '등록되었습니다.'));
        try {
          localStorage.removeItem(ADMIN_DRAFT_KEY);
        } catch {
          /* ignore */
        }
        setLocalDraftBanner(null);
        fetchArticles();
        if (keepEditing) {
          // 신규 등록 후 이어서 쓰려면 서버가 준 id를 반영
          const createdId = (result as { article?: { id?: number } }).article?.id;
          if (!editingId && createdId) {
            setEditingId(createdId);
            setFormData((prev) => ({ ...prev, status: nextStatus, reviewNote: nextReviewNote || '' }));
          } else {
            setFormData((prev) => ({ ...prev, status: nextStatus, reviewNote: nextReviewNote || '' }));
          }
        } else {
          handleCancelEdit();
        }
        return true;
      }
      setError(result.message || '작업에 실패했습니다.');
      return false;
    } catch {
      setError('서버와 통신 중 문제가 발생했습니다.');
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistArticle();
  };

  const requestReview = async () => {
    if (!formData.title.trim() || !formData.content.trim()) {
      setError('제목과 본문을 채운 뒤 검토 요청하세요.');
      return;
    }
    await persistArticle({ status: 'pending_review', reviewNote: '' });
  };

  const approvePublish = async () => {
    if (!canPublish) {
      setError('공개 권한이 없습니다. 관리자 계정 또는 마스터 비밀번호가 필요합니다.');
      return;
    }
    if (!confirm('검토를 승인하고 바로 공개할까요?')) return;
    await persistArticle({ status: 'published', reviewNote: '' });
  };

  const rejectReview = async () => {
    const note = window.prompt('반려 사유를 입력하세요 (작성자에게 표시됩니다)', formData.reviewNote || '');
    if (note === null) return;
    if (!note.trim()) {
      setError('반려 사유를 입력해 주세요.');
      return;
    }
    await persistArticle({ status: 'draft', reviewNote: note.trim() });
  };

  const selectedCategoryName = categories.find((c) => String(c.id) === formData.categoryId)?.name;

  if (loading) {
    return <div className="container mx-auto px-4 py-8"><p>Loading categories...</p></div>;
  }

  return (
    <div className="w-full max-w-[1680px] mx-auto px-3 md:px-5 py-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 border-b pb-4">
        <div>
          <h1 className={`text-2xl md:text-3xl font-black tracking-tighter ${editingId ? 'text-blue-600' : ''}`}>
            {editingId ? '기사 수정 워크스페이스' : '기사 작성 워크스페이스'}
          </h1>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground mt-1">
            목록 · 에디터 · AI / 미리보기
            {staffRole
              ? ` · ${staffName || staffRole} (${staffRole === 'admin' ? '관리자' : '편집자'})`
              : formData.password
                ? ' · 마스터 비밀번호'
                : ' · 로그인 권장'}
            {autosaveLabel ? ` · ${autosaveLabel}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {editingId ? (
            <button
              type="button"
              onClick={handleCancelEdit}
              className="px-4 py-2 rounded-xl border text-xs font-bold hover:bg-muted"
            >
              수정 취소
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => router.push('/')}
            className="px-4 py-2 rounded-xl border text-xs font-bold hover:bg-muted"
          >
            사이트로
          </button>
        </div>
      </div>

      {localDraftBanner && (
        <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-xs font-bold text-amber-900">
            로컬 자동저장본이 있습니다 ({new Date(localDraftBanner.savedAt).toLocaleString('ko-KR')}).
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-[10px] font-black"
              onClick={() => {
                const p = localDraftBanner.payload;
                setFormData((prev) => ({
                  ...prev,
                  title: p.title || '',
                  slug: p.slug || '',
                  content: p.content || '',
                  status: p.status || 'draft',
                  thumbnailKey: p.thumbnailKey || '',
                  categoryId: p.categoryId || '',
                  excerpt: p.excerpt || '',
                  seoKeywords: p.seoKeywords || '',
                  scheduledAt: p.scheduledAt || '',
                  reviewNote: p.reviewNote || '',
                }));
                if (localDraftBanner.editingId) setEditingId(localDraftBanner.editingId);
                setLocalDraftBanner(null);
              }}
            >
              복원
            </button>
            <button
              type="button"
              className="px-3 py-1.5 rounded-xl border text-[10px] font-black"
              onClick={() => {
                try {
                  localStorage.removeItem(ADMIN_DRAFT_KEY);
                } catch {
                  /* ignore */
                }
                setLocalDraftBanner(null);
              }}
            >
              무시
            </button>
          </div>
        </div>
      )}
      
      {error && (
        <div className="bg-destructive/10 text-destructive p-4 rounded-md mb-4 font-bold text-sm whitespace-pre-wrap">
          {error}
        </div>
      )}
      
      {success && (
        <div className="bg-green-50 text-green-700 p-4 rounded-md mb-4 font-bold text-sm border border-green-200">
          {success}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[240px_minmax(0,1fr)_360px] gap-5 items-start">
        {/* 좌측: 기사 목록 */}
        <aside className="xl:sticky xl:top-4 space-y-3 max-h-[calc(100vh-6rem)] overflow-y-auto rounded-2xl border bg-white p-3">
          <div className="flex gap-1 p-1 bg-muted rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`flex-1 py-2 rounded-lg text-[10px] font-black ${activeTab === 'all' ? 'bg-background shadow' : 'text-muted-foreground'}`}
            >
              전체
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('draft')}
              className={`flex-1 py-2 rounded-lg text-[10px] font-black ${activeTab === 'draft' ? 'bg-background shadow' : 'text-muted-foreground'}`}
            >
              임시
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('review')}
              className={`flex-1 py-2 rounded-lg text-[10px] font-black ${activeTab === 'review' ? 'bg-background shadow' : 'text-muted-foreground'}`}
            >
              검토
            </button>
          </div>
          <input
            type="text"
            placeholder="목록 검색…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full px-3 py-2 bg-muted/40 rounded-xl text-[11px] font-bold outline-none focus:ring-2 focus:ring-primary"
          />
          <div className="space-y-1.5">
            {listLoading ? (
              <p className="text-[10px] text-muted-foreground text-center py-8 flex items-center justify-center gap-2">
                <Loader2 className="w-3 h-3 animate-spin" /> 불러오는 중…
              </p>
            ) : (
              articles.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => void handleLoadForEdit(item)}
                  className={`w-full text-left p-3 rounded-xl border transition-all ${
                    editingId === item.id
                      ? 'border-primary bg-primary/5'
                      : 'border-transparent hover:bg-muted/50'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <span
                      className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded ${articleStatusBadgeClass(item.status)}`}
                    >
                      {articleStatusLabel(item.status)}
                    </span>
                  </div>
                  <p className="text-xs font-bold line-clamp-2 leading-snug">{item.title}</p>
                </button>
              ))
            )}
            {!listLoading && articles.length === 0 && (
              <p className="text-[10px] text-muted-foreground text-center py-8">기사 없음</p>
            )}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 border-t text-[9px] font-black">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2 py-1 rounded-lg border disabled:opacity-30"
              >
                이전
              </button>
              <span className="text-muted-foreground">
                {currentPage}/{totalPages} · {totalArticles}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-2 py-1 rounded-lg border disabled:opacity-30"
              >
                다음
              </button>
            </div>
          )}
        </aside>

        {/* 중앙: 작성 폼 */}
        <main>
      <form onSubmit={handleSubmit} className="space-y-5 bg-muted/20 p-5 md:p-6 rounded-2xl border">
        
        {/* 보안: 관리자 비밀번호 (옵션 기능) */}
        <div className="grid gap-2">
          <label className="text-sm font-bold">관리자 인증 비밀번호</label>
          <input
            type="password"
            name="password"
            value={formData.password}
            onChange={handleChange}
            placeholder="업로드를 위해 비밀번호를 입력하세요 (선택)"
            className="border p-2 rounded-md bg-background focus:ring-2 focus:ring-primary outline-none"
          />
          <p className="text-xs text-muted-foreground">env.ADMIN_PASSWORD가 설정된 경우 입력 필수</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="grid gap-2">
            <label className="text-sm font-bold">기사 제목 *</label>
            <input
              type="text"
              name="title"
              value={formData.title}
              onChange={handleChange}
              placeholder="뉴스 제목을 입력하세요"
              required
              className="border p-2 rounded-md bg-background focus:ring-2 focus:ring-primary outline-none"
            />
          </div>

          <div className="grid gap-2">
            <label className="text-sm font-bold">URL 슬러그 (Slug) *</label>
            <input
              type="text"
              name="slug"
              value={formData.slug}
              onChange={handleChange}
              placeholder="url-path-name"
              required
              className="border p-2 rounded-md bg-background focus:ring-2 focus:ring-primary outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="grid gap-2">
            <label className="text-sm font-bold">발행 상태 *</label>
            <select
              name="status"
              value={formData.status}
              onChange={handleChange}
              className="border p-2 rounded-md bg-background focus:ring-2 focus:ring-primary outline-none"
            >
              <option value="draft">임시저장 (Draft)</option>
              <option value="pending_review">검토 요청 (Review)</option>
              {canPublish || formData.status === 'scheduled' ? (
                <option value="scheduled">예약 발행 (Scheduled)</option>
              ) : null}
              {canPublish || formData.status === 'published' ? (
                <option value="published">공개 (Published)</option>
              ) : null}
            </select>
            {!canPublish ? (
              <p className="text-[10px] text-muted-foreground mt-1">
                편집자는 공개·예약이 제한됩니다. 작성 후「검토 요청」을 사용하세요.
              </p>
            ) : null}
            {formData.status === 'scheduled' ? (
              <div className="grid gap-1 mt-2">
                <label className="text-xs font-bold text-muted-foreground">예약 시각</label>
                <input
                  type="datetime-local"
                  name="scheduledAt"
                  value={formData.scheduledAt}
                  onChange={handleChange}
                  required
                  className="border p-2 rounded-md bg-background focus:ring-2 focus:ring-primary outline-none text-sm"
                />
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2 mt-2">
              {(formData.status === 'draft' || formData.status === 'pending_review') && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void requestReview()}
                  className="px-3 py-1.5 rounded-lg bg-violet-600 text-white text-[10px] font-black disabled:opacity-50"
                >
                  검토 요청
                </button>
              )}
              {formData.status === 'pending_review' && canPublish && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void approvePublish()}
                  className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-[10px] font-black disabled:opacity-50"
                >
                  승인·공개
                </button>
              )}
              {formData.status === 'pending_review' && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void rejectReview()}
                  className="px-3 py-1.5 rounded-lg border border-orange-300 text-orange-700 text-[10px] font-black disabled:opacity-50"
                >
                  반려
                </button>
              )}
            </div>
            {formData.reviewNote ? (
              <div className="mt-2 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-[11px] text-orange-900">
                <p className="font-black mb-0.5">반려·검토 메모</p>
                <p className="leading-relaxed whitespace-pre-wrap">{formData.reviewNote}</p>
              </div>
            ) : null}
          </div>
          <div className="grid gap-2">
            <label className="text-sm font-bold flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" />
              카테고리 (SEO 토픽)
            </label>
            <select
              name="categoryId"
              value={formData.categoryId}
              onChange={handleChange}
              className="border p-2 rounded-md bg-background focus:ring-2 focus:ring-primary outline-none"
            >
              <option value="">선택 안 함</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* SEO / AEO / GEO 메타 */}
        <div className="grid gap-4 p-4 bg-emerald-50/50 border border-emerald-200/60 rounded-xl">
          <div className="flex items-center gap-2 text-emerald-800">
            <Search className="w-4 h-4" />
            <span className="text-sm font-black">SEO · AEO · GEO 메타</span>
          </div>
          <div className="grid gap-2">
            <label className="text-sm font-bold">메타 설명 (excerpt) — 검색·AI 요약용 120~155자</label>
            <textarea
              name="excerpt"
              value={formData.excerpt}
              onChange={handleChange}
              rows={2}
              maxLength={180}
              placeholder="핵심 사실을 담은 요약. 비우면 본문 앞부분으로 자동 생성됩니다."
              className="border p-2 rounded-md bg-background focus:ring-2 focus:ring-primary outline-none text-sm"
            />
            <p className="text-[10px] text-muted-foreground text-right">{formData.excerpt.length}/155 권장</p>
          </div>
          <div className="grid gap-2">
            <label className="text-sm font-bold flex items-center gap-2">
              <Tags className="w-4 h-4" />
              키워드 (쉼표 구분)
            </label>
            <input
              type="text"
              name="seoKeywords"
              value={formData.seoKeywords}
              onChange={handleChange}
              placeholder="3D 프린팅, 적층제조, SLM, ..."
              className="border p-2 rounded-md bg-background focus:ring-2 focus:ring-primary outline-none text-sm"
            />
          </div>
        </div>

        {/* 게시 대상 사이트 선택 */}
        <div className="grid gap-3 p-4 bg-primary/5 border border-primary/20 rounded-xl">
          <label className="text-sm font-black text-primary">게시 대상 사이트</label>
          <p className="text-xs text-muted-foreground">최소 1개 이상 선택하세요.</p>
          <div className="flex flex-col gap-3">
            <label className="flex items-center gap-3 cursor-pointer group">
              <input
                type="checkbox"
                checked={publishToTimes}
                onChange={(e) => setPublishToTimes(e.target.checked)}
                className="w-4 h-4 rounded accent-primary"
              />
              <div>
                <span className="font-bold text-sm">3D프린팅타임즈</span>
                <span className="ml-2 text-xs text-muted-foreground">wow3dprinting.co.kr</span>
              </div>
            </label>
            <label className="flex items-center gap-3 cursor-pointer group">
              <input
                type="checkbox"
                checked={publishToWow3d}
                onChange={(e) => setPublishToWow3d(e.target.checked)}
                className="w-4 h-4 rounded"
                style={{ accentColor: '#F97316' }}
              />
              <div>
                <span className="font-bold text-sm">와우3D프린팅타임즈</span>
                <span className="ml-2 text-xs text-muted-foreground">wow3dprinting.com</span>
              </div>
            </label>
          </div>
          <div className="text-[10px] font-bold text-muted-foreground/60 pt-1 border-t">
            현재 선택: {publishToTimes && publishToWow3d ? '양쪽 동시 게시' : publishToTimes ? '3D프린팅타임즈만' : publishToWow3d ? '와우3D프린팅타임즈만' : '선택 없음'}
          </div>
        </div>

        <div className="grid gap-3">
          <label className="text-sm font-bold flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-primary" />
            썸네일 이미지 업로드
          </label>
          <div className="relative group rounded-[1.5rem] overflow-hidden border-2 border-dashed border-primary/20 bg-primary/5 hover:bg-primary/10 transition-colors w-full max-w-2xl mx-auto aspect-[3/1] flex flex-col items-center justify-center cursor-pointer">
            {isProcessingImage ? (
              <div className="flex flex-col items-center justify-center p-8 text-center text-primary/60">
                <Loader2 className="w-12 h-12 mb-4 animate-spin opacity-50" />
                <span className="text-[11px] font-black tracking-widest uppercase animate-pulse">이미지 최적화 중...</span>
              </div>
            ) : thumbnailPreview ? (
              <>
                <img 
                  src={thumbnailPreview.startsWith('//') ? `https:${thumbnailPreview}` : thumbnailPreview} 
                  alt="Thumbnail Preview" 
                  className="w-full h-full object-contain bg-muted"
                />
                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4">
                   <label className="cursor-pointer p-3 bg-white/20 hover:bg-white/40 text-white rounded-full backdrop-blur-sm transition-colors">
                      <UploadCloud className="w-5 h-5" />
                      <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                   </label>
                   <button 
                     type="button" 
                     onClick={handleClearThumbnail}
                     className="p-3 bg-red-500/80 hover:bg-red-500 text-white rounded-full backdrop-blur-sm transition-colors"
                   >
                     <X className="w-5 h-5" />
                   </button>
                </div>
              </>
            ) : (
              <label className="w-full h-full cursor-pointer flex flex-col items-center justify-center p-4 text-center text-primary/60 hover:text-primary transition-colors">
                <UploadCloud className="w-8 h-8 mb-2 opacity-50" />
                <span className="text-[11px] font-black tracking-widest uppercase mb-1">클릭하여 썸네일 업로드</span>
                <span className="text-[9px] uppercase font-bold opacity-60">JPG, PNG, WEBP 지원</span>
                <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
              </label>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2">
          <div className="flex items-end justify-between gap-3">
            <label className="text-sm font-bold flex items-center gap-2">
              <Edit3 className="w-4 h-4 text-primary" />
              본문 *
            </label>
            <p className="text-[10px] text-muted-foreground hidden sm:block">
              에디터「전체화면」으로 집중 작성 · `/` 삽입 · PDF는「자료」
            </p>
          </div>
          <Suspense fallback={<div className="h-[70vh] w-full bg-muted animate-pulse rounded-2xl" />}>
            <TiptapEditor
              content={formData.content}
              onChange={handleEditorChange}
              adminPassword={formData.password}
              onSelectionTextChange={setSelectionText}
            />
          </Suspense>
        </div>

        {/* sticky 하단 액션바 */}
        <div className="sticky bottom-0 z-20 -mx-5 md:-mx-6 px-5 md:px-6 py-3 border-t bg-background/95 backdrop-blur-md rounded-b-2xl shadow-[0_-8px_24px_rgba(0,0,0,0.06)]">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <div className="text-[10px] font-bold text-muted-foreground min-w-0">
              <span className={articleStatusBadgeClass(formData.status) + ' px-2 py-0.5 rounded-full uppercase mr-2'}>
                {articleStatusLabel(formData.status)}
              </span>
              {formData.title ? (
                <span className="truncate">{formData.title}</span>
              ) : (
                <span>제목 미입력</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 justify-end">
              {editingId ? (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="px-3 py-2 rounded-xl border text-xs font-bold hover:bg-muted"
                >
                  취소
                </button>
              ) : null}
              <button
                type="button"
                disabled={submitting}
                onClick={() => void persistArticle({ status: 'draft', keepEditing: true })}
                className="px-3 py-2 rounded-xl border text-xs font-bold hover:bg-muted disabled:opacity-50"
              >
                임시저장
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void requestReview()}
                className="px-3 py-2 rounded-xl bg-violet-600 text-white text-xs font-black disabled:opacity-50"
              >
                검토요청
              </button>
              {canPublish ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void persistArticle({ status: 'published', reviewNote: '' })}
                  className="px-3 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-black disabled:opacity-50"
                >
                  {submitting ? '처리 중…' : '공개'}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-black disabled:opacity-50"
                >
                  {submitting ? '저장 중…' : editingId ? '저장' : '등록'}
                </button>
              )}
            </div>
          </div>
        </div>
      </form>

      {/* 상세 관리(삭제·미리보기 링크) */}
      <div id="management-section" className="mt-10 mb-16 border-t pt-8">
        <div className="flex items-center justify-between mb-4 gap-4">
          <h2 className="text-lg font-black tracking-tighter">기사 관리</h2>
          <div className="flex gap-2 items-center">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-3 py-2 bg-muted/30 rounded-xl text-[10px] font-black outline-none"
            />
            <span className="text-muted-foreground text-xs">~</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-3 py-2 bg-muted/30 rounded-xl text-[10px] font-black outline-none"
            />
          </div>
        </div>
        <div className="grid gap-3">
          {articles.map((item) => (
            <div
              key={item.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border p-4 rounded-2xl"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[8px] font-black uppercase ${articleStatusBadgeClass(item.status)}`}
                  >
                    {articleStatusLabel(item.status)}
                  </span>
                  <span className="text-[10px] text-muted-foreground uppercase">{item.targetSites}</span>
                </div>
                <p className="text-sm font-bold truncate">{item.title}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleLoadForEdit(item)}
                  className="px-3 py-2 rounded-xl bg-blue-50 text-blue-600 text-[10px] font-black"
                >
                  수정
                </button>
                <a
                  href={`/articles/${item.slug}`}
                  target="_blank"
                  className="p-2 rounded-xl border text-muted-foreground"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  className="p-2 rounded-xl bg-red-50 text-red-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
          {totalPages > 1 && (
            <div className="flex justify-center gap-2 pt-4">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="p-2 rounded-xl border disabled:opacity-30"
              >
                <ArrowRight className="w-4 h-4 rotate-180" />
              </button>
              <span className="text-xs font-bold self-center">
                {currentPage} / {totalPages} ({totalArticles})
              </span>
              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="p-2 rounded-xl border disabled:opacity-30"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
        </main>

        {/* 우측: AI + 미리보기 */}
        <aside className="xl:sticky xl:top-4 space-y-3 max-h-[calc(100vh-6rem)] overflow-y-auto">
          <div className="flex flex-wrap p-1 bg-muted rounded-xl border gap-0.5">
            {(
              [
                ['ai', 'AI'],
                ['docs', '자료'],
                ['check', '체크'],
                ['links', '링크'],
                ['preview', '미리보기'],
                ['versions', '버전'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRightTab(key)}
                className={`flex-1 min-w-[3.8rem] py-2 rounded-lg text-[10px] font-black ${
                  rightTab === key ? 'bg-background shadow' : 'text-muted-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {rightTab === 'ai' ? (
            <Suspense fallback={<div className="h-[200px] w-full bg-primary/5 animate-pulse rounded-2xl" />}>
              <AiToolbox
                compact
                adminPassword={formData.password}
                selectionText={selectionText}
                onApply={(data) => {
                  setFormData((prev) => ({
                    ...prev,
                    title: data.title || prev.title,
                    slug:
                      data.slug ||
                      (data.title ? toSeoSlug(data.title) : '') ||
                      prev.slug,
                    content: data.content
                      ? ensureHtmlContent(data.content)
                      : prev.content,
                    excerpt:
                      data.excerpt ||
                      (data.content
                        ? autoExcerptFromContent(data.content) || prev.excerpt
                        : prev.excerpt),
                    seoKeywords: data.keywords || prev.seoKeywords,
                  }));
                  if (data.content) setRightTab('check');
                }}
                onAppendContent={(text) => {
                  const chunk = ensureHtmlContent(text);
                  setFormData((prev) => ({
                    ...prev,
                    content: prev.content ? `${prev.content.trimEnd()}\n${chunk}` : chunk,
                  }));
                }}
              />
            </Suspense>
          ) : rightTab === 'docs' ? (
            <div className="rounded-2xl border bg-white p-3 space-y-3">
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground px-1">
                자료 · 문서 추출
              </p>
              <Suspense fallback={<div className="h-[80px] w-full bg-primary/5 animate-pulse rounded-2xl" />}>
                <DocumentUploader
                  onExtract={(text) => {
                    const chunk = ensureHtmlContent(text);
                    setFormData((prev) => ({
                      ...prev,
                      content: prev.content ? `${prev.content.trimEnd()}\n${chunk}` : chunk,
                      excerpt: prev.excerpt || autoExcerptFromContent(chunk),
                    }));
                  }}
                />
              </Suspense>
              <p className="text-[10px] text-muted-foreground px-1 leading-relaxed">
                PDF·DOCX 본문을 추출해 에디터 끝에 붙입니다. AI 초안은「AI」탭을 사용하세요.
              </p>
            </div>
          ) : rightTab === 'check' ? (
            <Suspense fallback={<div className="h-[160px] bg-muted animate-pulse rounded-2xl" />}>
              <ArticleChecklistPanel
                title={formData.title}
                excerpt={formData.excerpt}
                keywords={formData.seoKeywords}
                content={formData.content}
              />
            </Suspense>
          ) : rightTab === 'links' ? (
            <Suspense fallback={<div className="h-[160px] bg-muted animate-pulse rounded-2xl" />}>
              <RelatedArticlesPanel
                adminPassword={formData.password}
                excludeId={editingId}
                onInsert={(html) => {
                  setFormData((prev) => ({
                    ...prev,
                    content: prev.content ? `${prev.content.trimEnd()}\n${html}` : html,
                  }));
                }}
              />
            </Suspense>
          ) : rightTab === 'preview' ? (
            <div className="rounded-2xl border bg-white p-3 min-h-[420px]">
              <Suspense fallback={<div className="h-[280px] bg-muted animate-pulse rounded-2xl" />}>
                <ArticlePreviewPanel
                  title={formData.title}
                  excerpt={formData.excerpt}
                  contentHtml={formData.content}
                  thumbnailUrl={thumbnailPreview}
                  categoryName={selectedCategoryName}
                />
              </Suspense>
            </div>
          ) : (
            <Suspense fallback={<div className="h-[120px] bg-muted animate-pulse rounded-2xl" />}>
              <ArticleVersionsPanel
                articleId={editingId}
                adminPassword={formData.password}
                currentContent={formData.content}
                currentTitle={formData.title}
                onRestored={(article) => {
                  setFormData((prev) => ({
                    ...prev,
                    title: article.title || prev.title,
                    slug: article.slug || prev.slug,
                    content: article.content || prev.content,
                    excerpt: article.excerpt || prev.excerpt,
                    seoKeywords: article.seoKeywords || prev.seoKeywords,
                    status: article.status || prev.status,
                    thumbnailKey: article.thumbnailKey || '',
                    categoryId: article.categoryId ? String(article.categoryId) : '',
                  }));
                  setThumbnailPreview(
                    article.thumbnailKey
                      ? article.thumbnailKey.startsWith('http') || article.thumbnailKey.startsWith('//')
                        ? article.thumbnailKey
                        : `/api/assets/${article.thumbnailKey}`
                      : null,
                  );
                  setRightTab('check');
                }}
              />
            </Suspense>
          )}
        </aside>
      </div>
    </div>
  );
}
