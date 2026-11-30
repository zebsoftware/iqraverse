-- Candidate migration; apply only to disposable database until reviewed.
BEGIN;
-- Legacy local sessions remain NULL and must be rejected by production auth.
ALTER TABLE auth_session_families ADD COLUMN transport TEXT;
ALTER TABLE auth_session_families ADD CONSTRAINT auth_session_transport_valid
  CHECK (transport IS NULL OR transport IN ('web','native'));

-- Versioned blueprint; existing syllabus and subject relations are retained.
ALTER TABLE syllabus_versions ADD CONSTRAINT syllabus_id_variant_unique UNIQUE(id,variant_id);
ALTER TABLE subjects ADD CONSTRAINT subject_id_syllabus_unique UNIQUE(id,syllabus_version_id);
CREATE TABLE blueprints (
  id UUID PRIMARY KEY, variant_id UUID NOT NULL REFERENCES exam_variants(id) ON DELETE RESTRICT ON UPDATE CASCADE, syllabus_version_id UUID NOT NULL,
  code TEXT NOT NULL, name TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>0),
  duration_seconds INTEGER NOT NULL CHECK(duration_seconds>0),
  is_full_length BOOLEAN NOT NULL, retake_limit INTEGER CHECK(retake_limit>0),
  difficulty_quotas JSONB, scoring_policy JSONB NOT NULL, integrity_policy JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
  evidence_reference TEXT, reviewed_by_id UUID REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  reviewed_at TIMESTAMPTZ(3), published_at TIMESTAMPTZ(3),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT blueprint_syllabus_scope FOREIGN KEY(syllabus_version_id,variant_id) REFERENCES syllabus_versions(id,variant_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  UNIQUE(variant_id,code,version), UNIQUE(id,syllabus_version_id), UNIQUE(id,variant_id,syllabus_version_id),
  CHECK(status<>'published' OR (reviewed_by_id IS NOT NULL AND reviewed_at IS NOT NULL AND published_at IS NOT NULL AND evidence_reference IS NOT NULL AND length(trim(evidence_reference))>0))
);
CREATE UNIQUE INDEX blueprints_one_published_per_code ON blueprints(variant_id,code) WHERE status='published';
CREATE TABLE blueprint_sections (
  blueprint_id UUID NOT NULL, syllabus_version_id UUID NOT NULL, subject_id UUID NOT NULL,
  quota INTEGER NOT NULL CHECK(quota>0), formats JSONB NOT NULL CHECK(formats='["single_select"]'::jsonb),
  PRIMARY KEY(blueprint_id,subject_id),
  CONSTRAINT section_blueprint_scope FOREIGN KEY(blueprint_id,syllabus_version_id) REFERENCES blueprints(id,syllabus_version_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT section_subject_scope FOREIGN KEY(subject_id,syllabus_version_id) REFERENCES subjects(id,syllabus_version_id) ON DELETE RESTRICT ON UPDATE CASCADE
);
ALTER TABLE assessments ADD COLUMN blueprint_id UUID;
ALTER TABLE assessments ADD CONSTRAINT assessment_blueprint_scope
 FOREIGN KEY(blueprint_id,variant_id,syllabus_version_id) REFERENCES blueprints(id,variant_id,syllabus_version_id) ON DELETE RESTRICT ON UPDATE CASCADE;
-- Preflight existing rows before adding the following check. Do not invent a blueprint for legacy mock rows.
ALTER TABLE assessments ADD CONSTRAINT assessment_mock_blueprint_required
 CHECK((mode='mock' AND blueprint_id IS NOT NULL) OR (mode<>'mock' AND blueprint_id IS NULL));

ALTER TABLE attempts ADD CONSTRAINT attempt_id_family_unique UNIQUE(id,session_family_id);
CREATE TABLE attempt_integrity_events (
 attempt_id UUID NOT NULL, event_id UUID NOT NULL, session_family_id UUID NOT NULL REFERENCES auth_session_families(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 type TEXT NOT NULL CHECK(type='screen_away'),
 received_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(attempt_id,event_id),
 CONSTRAINT event_attempt_family_scope FOREIGN KEY(attempt_id,session_family_id) REFERENCES attempts(id,session_family_id) ON DELETE RESTRICT ON UPDATE CASCADE
);
-- The existing sixth migration already has the unique active-mock-per-user index.

-- Immutable approved content. Retire current flag without editing the historical key.
CREATE FUNCTION protect_approved_question_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status='approved' THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Approved version cannot be deleted'; END IF;
   IF (to_jsonb(NEW)-'is_current') IS DISTINCT FROM (to_jsonb(OLD)-'is_current') THEN
     RAISE EXCEPTION 'Approved version content is immutable';
   END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER question_version_immutable_after_approval BEFORE UPDATE OR DELETE ON question_versions
 FOR EACH ROW EXECUTE FUNCTION protect_approved_question_version();

-- Trusted operator audit records. Never put keys, tokens, passwords or raw private documents in details.
CREATE TABLE audit_events (
 id UUID PRIMARY KEY, actor_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 action TEXT NOT NULL, target_type TEXT NOT NULL, target_id UUID NOT NULL,
 evidence_reference TEXT, created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX audit_events_target_idx ON audit_events(target_type,target_id,created_at);


COMMIT;
