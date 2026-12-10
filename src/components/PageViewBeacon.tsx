'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

/** 페이지를 열거나 이동할 때마다 방문 통계(/api/pv)에 경로를 알린다 */
export default function PageViewBeacon() {
  const pathname = usePathname();
  const isFirstView = useRef(true);

  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin')) return;
    // 외부 유입 경로는 첫 화면에서만 의미가 있다
    const referrer = isFirstView.current ? document.referrer : '';
    isFirstView.current = false;

    fetch('/api/pv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: pathname, referrer }),
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  return null;
}
