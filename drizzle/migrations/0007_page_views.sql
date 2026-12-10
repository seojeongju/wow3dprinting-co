-- 방문 통계 (날짜별 페이지뷰). 앱이 첫 기록 때 같은 문으로 자동 생성하므로 수동 적용은 선택 사항.
CREATE TABLE IF NOT EXISTS page_views (
  day text NOT NULL,
  site text NOT NULL,
  path text NOT NULL,
  referrer text NOT NULL DEFAULT '',
  device text NOT NULL,
  views integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, site, path, referrer, device)
);
