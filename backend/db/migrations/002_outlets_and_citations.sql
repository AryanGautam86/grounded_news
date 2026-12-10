-- 002: outlet per article (distinct-coverage counts), citation mapping per summary.

alter table articles add column if not exists outlet text;
create index if not exists articles_outlet_idx on articles (story_id, outlet);

alter table stories add column if not exists has_x boolean not null default false;
alter table stories add column if not exists last_published_at timestamptz;
-- How many outlets the story had when it was last summarised; re-summarise when it grows.
alter table stories add column if not exists summarized_count int not null default 0;
-- Citation [n] in bullets refers to cited_article_ids[n] (1-based, as shown to the model).
alter table stories add column if not exists cited_article_ids bigint[] not null default '{}';

create index if not exists stories_last_published_idx on stories (last_published_at desc);
