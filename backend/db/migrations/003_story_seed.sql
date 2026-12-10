-- 003: keep the first article's vector on the story row, so loading live stories
-- for clustering is one query instead of downloading every article's vector.

alter table stories add column if not exists seed vector(384);

update stories s set seed = a.embedding
from (select distinct on (story_id) story_id, embedding from articles
      where story_id is not null and embedding is not null
      order by story_id, published_at) a
where a.story_id = s.id and s.seed is null;
