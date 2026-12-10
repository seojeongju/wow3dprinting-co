'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';

const MIN_PASSWORD_LENGTH = 8;

const inputClass =
  'h-12 w-full rounded-lg border bg-background px-4 text-base outline-none focus:border-foreground transition-colors';

/** 비밀번호 변경과 로그아웃 (/admin/account) */
export default function AccountForm() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`새 비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('새 비밀번호와 확인 입력이 서로 다릅니다.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        setError(data.message || '비밀번호를 변경하지 못했습니다.');
        return;
      }
      setSuccess('비밀번호를 변경했습니다. 다른 기기에서는 새 비밀번호로 다시 로그인해야 합니다.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setError('네트워크 오류로 변경하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/admin/auth', { method: 'DELETE' }).catch(() => {});
    window.location.href = '/';
  };

  return (
    <div className="flex flex-col gap-10">
      <form onSubmit={handleSubmit} className="flex flex-col gap-5 rounded-lg border p-6 md:p-8">
        <h2 className="text-lg font-bold">비밀번호 변경</h2>

        <div className="flex flex-col gap-2">
          <label htmlFor="account-current-password" className="text-sm font-bold">현재 비밀번호</label>
          <input
            id="account-current-password"
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            className={inputClass}
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="account-new-password" className="text-sm font-bold">새 비밀번호</label>
          <input
            id="account-new-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            aria-describedby="account-new-password-hint"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            className={inputClass}
          />
          <p id="account-new-password-hint" className="text-xs text-muted-foreground">
            {MIN_PASSWORD_LENGTH}자 이상. 다른 곳에서 쓰지 않는 비밀번호를 권장합니다.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="account-confirm-password" className="text-sm font-bold">새 비밀번호 확인</label>
          <input
            id="account-confirm-password"
            type="password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            className={inputClass}
          />
        </div>

        {error ? <p role="alert" className="text-sm font-bold text-destructive">{error}</p> : null}
        {success ? <p role="status" className="text-sm font-bold text-foreground">{success}</p> : null}

        <button
          type="submit"
          disabled={submitting}
          className="flex h-12 items-center justify-center gap-2 rounded-lg bg-foreground px-5 text-base font-bold text-background transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          비밀번호 변경
        </button>
      </form>

      <div className="flex items-center justify-between gap-4 rounded-lg border p-6 md:px-8">
        <p className="text-sm text-muted-foreground">이 브라우저에서 로그아웃합니다.</p>
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-lg border px-4 py-2 text-sm font-bold hover:bg-muted transition-colors"
        >
          로그아웃
        </button>
      </div>
    </div>
  );
}
