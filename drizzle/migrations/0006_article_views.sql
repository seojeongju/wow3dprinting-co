-- 기사 조회수 (많이 본 기사). 앱이 첫 조회 때 같은 문으로 자동 생성하므로 수동 적용은 선택 사항.
CREATE TABLE IF NOT EXISTS article_views (
  article_id integer PRIMARY KEY NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  views integer NOT NULL DEFAULT 0
);
