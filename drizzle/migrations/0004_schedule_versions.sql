-- scheduled_at 은 프로덕션에 수동 ALTER 적용됨 (재적용 시 중복 오류 방지)
-- 신규 환경은 배포 전 `ALTER TABLE articles ADD COLUMN scheduled_at integer;` 실행
CREATE TABLE IF NOT EXISTS `article_versions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`article_id` integer NOT NULL,
	`title` text NOT NULL,
	`slug` text NOT NULL,
	`content` text NOT NULL,
	`excerpt` text,
	`seo_keywords` text,
	`status` text,
	`target_sites` text,
	`thumbnail_key` text,
	`category_id` integer,
	`note` text,
	`created_at` integer,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `article_versions_article_id_idx` ON `article_versions` (`article_id`);
