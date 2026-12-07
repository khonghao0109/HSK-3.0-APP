-- M7.4b1: retrievable content of rag-api (ADR-010 §2: gemini-embedding-2 at 768 dimensions).
-- Rows come from the backend export (docs/ai/chat-spec.md §3); no user data lives here.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE rag_document (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- word:{id} | grammar:{code} | topic:{lessonId}:{topicId} | lesson:{id}
  source_key      text NOT NULL UNIQUE,
  source_type     text NOT NULL CHECK (source_type IN ('word', 'grammar', 'topic', 'lesson')),
  level           text,
  title           text NOT NULL,
  content         text NOT NULL,
  -- Hash of the exported row: an unchanged row is not embedded again.
  content_sha256  text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  citation        jsonb NOT NULL,
  app_path        text,
  embedding_model text,
  embedding       vector(768),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK ((embedding IS NULL) = (embedding_model IS NULL))
);
