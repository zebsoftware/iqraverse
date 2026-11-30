-- Review candidate: curriculum-only text learning. Existing migrations untouched.
BEGIN;
CREATE TABLE resources (
 id UUID PRIMARY KEY, code TEXT NOT NULL UNIQUE, owner_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE resource_versions (
 id UUID PRIMARY KEY, resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 source_id UUID NOT NULL REFERENCES sources(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 version INTEGER NOT NULL CHECK(version>0), title TEXT NOT NULL CHECK(length(trim(title))>0),
 summary TEXT NOT NULL CHECK(length(trim(summary))>0), body_text TEXT NOT NULL CHECK(length(trim(body_text))>0),
 checksum TEXT NOT NULL CHECK(checksum ~ '^[a-f0-9]{64}$'),
 review_status TEXT NOT NULL DEFAULT 'draft' CHECK(review_status IN ('draft','approved','rejected')),
 index_status TEXT NOT NULL DEFAULT 'not_indexed' CHECK(index_status='not_indexed'),
 reviewed_by_id UUID REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 reviewed_at TIMESTAMPTZ(3), review_notes TEXT,
 created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(resource_id,version),
 CHECK(review_status='draft' OR (reviewed_by_id IS NOT NULL AND reviewed_at IS NOT NULL AND review_notes IS NOT NULL AND length(trim(review_notes))>0))
);
CREATE INDEX resource_versions_source_id_review_status_idx ON resource_versions(source_id,review_status);
CREATE TABLE curriculum_lessons (
 id UUID PRIMARY KEY, topic_id UUID NOT NULL REFERENCES topics(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 code TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>0),
 resource_version_id UUID NOT NULL REFERENCES resource_versions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 sort_order INTEGER NOT NULL DEFAULT 0 CHECK(sort_order>=0),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
 published_at TIMESTAMPTZ(3), created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(topic_id,code,version),
 CHECK((status='draft' AND published_at IS NULL) OR (status<>'draft' AND published_at IS NOT NULL))
);
CREATE INDEX curriculum_lessons_topic_id_status_sort_order_idx ON curriculum_lessons(topic_id,status,sort_order);
CREATE INDEX curriculum_lessons_resource_version_id_idx ON curriculum_lessons(resource_version_id);
CREATE UNIQUE INDEX curriculum_lessons_one_published ON curriculum_lessons(topic_id,code) WHERE status='published';
CREATE FUNCTION enforce_resource_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP <> 'INSERT' AND OLD.review_status='approved' THEN
   RAISE EXCEPTION 'Approved resource versions are immutable';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF NEW.review_status='approved' AND EXISTS(SELECT 1 FROM resources r WHERE r.id=NEW.resource_id AND r.owner_id=NEW.reviewed_by_id) THEN
   RAISE EXCEPTION 'Independent reviewer required';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER resource_version_review_guard BEFORE INSERT OR UPDATE OR DELETE ON resource_versions FOR EACH ROW EXECUTE FUNCTION enforce_resource_review();
CREATE FUNCTION enforce_curriculum_lesson_publication() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'INSERT' AND OLD.status IN ('published','archived') THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Published lesson history cannot be deleted'; END IF;
   IF OLD.status='archived' OR NEW.status<>'archived' OR (to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status') THEN
     RAISE EXCEPTION 'Published lesson history is immutable except retirement';
   END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF NEW.status='published' AND NOT EXISTS (
   SELECT 1 FROM resource_versions rv JOIN resources r ON r.id=rv.resource_id JOIN sources s ON s.id=rv.source_id
   WHERE rv.id=NEW.resource_version_id AND rv.review_status='approved' AND rv.reviewed_by_id<>r.owner_id
     AND s.rights_status='authorized' AND s.reviewed_by_id IS NOT NULL AND s.reviewed_at IS NOT NULL AND length(trim(s.rights_evidence))>0
 ) THEN RAISE EXCEPTION 'Approved resource and authorized source required'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER curriculum_lesson_publication_guard BEFORE INSERT OR UPDATE OR DELETE ON curriculum_lessons FOR EACH ROW EXECUTE FUNCTION enforce_curriculum_lesson_publication();
COMMIT;
