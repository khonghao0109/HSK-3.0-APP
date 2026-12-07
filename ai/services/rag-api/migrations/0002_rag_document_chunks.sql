-- M7.4b3: one exported row is one document, split into chunks only when it is
-- longer than the ingest limit. Every chunk of a source repeats source_type,
-- level, title, citation, app_path and content_sha256. That hash covers the
-- stored values of the exported row, so it detects
-- a changed row; the stored chunks are still compared with the new ones, so a
-- changed chunk limit is noticed too.
ALTER TABLE rag_document
  ADD COLUMN chunk_index integer NOT NULL DEFAULT 0 CHECK (chunk_index >= 0);

ALTER TABLE rag_document DROP CONSTRAINT rag_document_source_key_key;
-- Its btree also serves every lookup by source_key; no other index is needed.
ALTER TABLE rag_document
  ADD CONSTRAINT rag_document_source_key_chunk_index_key UNIQUE (source_key, chunk_index);
