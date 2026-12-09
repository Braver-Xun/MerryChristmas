-- One transaction, shared by the SQL editor and the CloudBase HTTPS SQL endpoint.
DO $noel_install$
DECLARE
  client_role text;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(1642317102);
  CREATE SCHEMA IF NOT EXISTS noel_private;
  CREATE TABLE IF NOT EXISTS noel_private.cards (
    edit_hash text PRIMARY KEY,
    view_token text UNIQUE,
    revision integer NOT NULL DEFAULT 0,
    published_at text,
    edit_until text,
    expires_at text,
    revoked integer NOT NULL DEFAULT 0,
    config text
  );
  CREATE INDEX IF NOT EXISTS cards_expiry ON noel_private.cards (expires_at);
  CREATE TABLE IF NOT EXISTS noel_private.photos (
    card_key text NOT NULL REFERENCES noel_private.cards(edit_hash) ON DELETE CASCADE,
    id text NOT NULL,
    content bytea NOT NULL,
    PRIMARY KEY (card_key, id)
  );
  -- Each HTTPS request stages one photo. Only a completed publication makes it visible.
  CREATE TABLE IF NOT EXISTS noel_private.staged_photos (
    card_key text NOT NULL REFERENCES noel_private.cards(edit_hash) ON DELETE CASCADE,
    batch text NOT NULL,
    id text NOT NULL,
    content bytea NOT NULL,
    staged_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
    PRIMARY KEY (card_key, batch, id)
  );
  CREATE INDEX IF NOT EXISTS staged_photos_age ON noel_private.staged_photos (staged_at);
  ALTER TABLE noel_private.cards ENABLE ROW LEVEL SECURITY;
  ALTER TABLE noel_private.photos ENABLE ROW LEVEL SECURITY;
  ALTER TABLE noel_private.staged_photos ENABLE ROW LEVEL SECURITY;

  CREATE OR REPLACE FUNCTION noel_private.card_operation(action text, payload jsonb)
  RETURNS jsonb
  LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog
  AS $operation$
  DECLARE
    edit_key text := payload->>'key';
    batch_id text := payload->>'batch';
    next_config jsonb := payload->'config';
    selected_ids text[];
    card noel_private.cards%ROWTYPE;
    result jsonb;
    cleared integer;
    clock_utc timestamp;
    iso_format CONSTANT text := 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"';
    instant text;
  BEGIN
    CASE action
      WHEN 'health' THEN
        RETURN 'true'::jsonb;
      WHEN 'issue' THEN
        INSERT INTO noel_private.cards (edit_hash) VALUES (edit_key);
        RETURN 'true'::jsonb;
      WHEN 'edit', 'view' THEN
        IF action = 'edit' THEN
          SELECT * INTO card FROM noel_private.cards WHERE edit_hash = edit_key;
        ELSE
          SELECT * INTO card FROM noel_private.cards WHERE view_token = payload->>'token';
        END IF;
        IF NOT FOUND THEN RETURN 'null'::jsonb; END IF;
        IF card.revoked <> 0 OR card.expires_at <= to_char(clock_timestamp() AT TIME ZONE 'UTC', iso_format) THEN
          IF action = 'view' THEN RETURN '{"error":410}'::jsonb; END IF;
          card.config := NULL;
        END IF;
        RETURN to_jsonb(card);
      WHEN 'photo' THEN
        instant := to_char(clock_timestamp() AT TIME ZONE 'UTC', iso_format);
        SELECT CASE WHEN c.revoked <> 0 OR c.expires_at <= instant THEN '{"error":410}'::jsonb
               ELSE jsonb_build_object('revoked', c.revoked, 'expires_at', c.expires_at,
                      'content', replace(encode(p.content, 'base64'), chr(10), '')) END
          INTO result
          FROM noel_private.cards c
          LEFT JOIN noel_private.photos p
            ON p.card_key = c.edit_hash AND p.id = payload->>'id' AND c.revoked = 0
           AND c.expires_at > instant
          WHERE c.view_token = payload->>'token';
        RETURN coalesce(result, 'null'::jsonb);
      WHEN 'cleanup' THEN
        instant := to_char(clock_timestamp() AT TIME ZONE 'UTC', iso_format);
        UPDATE noel_private.cards SET config = NULL WHERE expires_at <= instant AND config IS NOT NULL;
        GET DIAGNOSTICS cleared = ROW_COUNT;
        DELETE FROM noel_private.photos p USING noel_private.cards c
          WHERE p.card_key = c.edit_hash AND c.expires_at <= instant;
        WITH stale AS (
          SELECT card_key, batch, id FROM noel_private.staged_photos
          WHERE staged_at <= clock_timestamp() - interval '1 hour' FOR UPDATE SKIP LOCKED
        )
        DELETE FROM noel_private.staged_photos s USING stale
          WHERE (s.card_key, s.batch, s.id) = (stale.card_key, stale.batch, stale.id);
        RETURN to_jsonb(cleared);
      WHEN 'discard' THEN
        PERFORM 1 FROM noel_private.cards WHERE edit_hash = edit_key FOR UPDATE;
        DELETE FROM noel_private.staged_photos WHERE card_key = edit_key AND batch = batch_id;
        RETURN 'true'::jsonb;
      WHEN 'stage', 'publish', 'revoke' THEN
        SELECT * INTO card FROM noel_private.cards WHERE edit_hash = edit_key FOR UPDATE;
        IF NOT FOUND THEN RETURN '{"error":404}'::jsonb; END IF;
      ELSE
        RETURN '{"error":400}'::jsonb;
    END CASE;

    IF action = 'revoke' THEN
      IF card.revoked = 0 THEN
        DELETE FROM noel_private.staged_photos WHERE card_key = edit_key;
        DELETE FROM noel_private.photos WHERE card_key = edit_key;
        UPDATE noel_private.cards SET revoked = 1, config = NULL, revision = revision + 1
          WHERE edit_hash = edit_key RETURNING * INTO card;
      END IF;
      RETURN to_jsonb(card);
    END IF;

    -- Read the clock after acquiring the lock, including time spent waiting for another publisher.
    clock_utc := clock_timestamp() AT TIME ZONE 'UTC';
    instant := to_char(clock_utc, iso_format);
    IF card.revoked <> 0 OR card.expires_at <= instant THEN RETURN '{"error":410}'::jsonb; END IF;
    IF card.edit_until <= instant THEN RETURN '{"error":403}'::jsonb; END IF;
    IF coalesce(length(batch_id), 0) NOT BETWEEN 1 AND 128 THEN RETURN '{"error":400}'::jsonb; END IF;

    IF action = 'stage' THEN
      IF coalesce(payload->>'id', '') !~ '^[A-Za-z0-9_-]{22}$'
         OR coalesce(length(payload->>'content'), 0) NOT BETWEEN 4 AND 546136 THEN
        RETURN '{"error":400}'::jsonb;
      END IF;
      INSERT INTO noel_private.staged_photos (card_key, batch, id, content)
        VALUES (edit_key, batch_id, payload->>'id', decode(payload->>'content', 'base64'))
        ON CONFLICT (card_key, batch, id) DO UPDATE SET content = EXCLUDED.content, staged_at = EXCLUDED.staged_at;
      RETURN 'true'::jsonb;
    END IF;

    IF (payload->>'revision')::integer IS DISTINCT FROM card.revision THEN RETURN '{"error":409}'::jsonb; END IF;
    IF jsonb_typeof(next_config->'photos') IS DISTINCT FROM 'array' THEN RETURN '{"error":400}'::jsonb; END IF;
    IF jsonb_array_length(next_config->'photos') NOT BETWEEN 3 AND 12 THEN RETURN '{"error":400}'::jsonb; END IF;
    selected_ids := ARRAY(SELECT jsonb_array_elements_text(next_config->'photos'));
    -- The age sweep can run on another instance while this transaction commits.
    PERFORM 1 FROM noel_private.staged_photos
      WHERE card_key = edit_key AND batch = batch_id AND id = ANY(selected_ids) FOR UPDATE;
    IF (SELECT count(DISTINCT id) FROM unnest(selected_ids) AS requested(id)) <> cardinality(selected_ids)
       OR EXISTS (
         SELECT 1 FROM unnest(selected_ids) AS requested(id)
          WHERE NOT EXISTS (SELECT 1 FROM noel_private.photos p WHERE p.card_key = edit_key AND p.id = requested.id)
            AND NOT EXISTS (SELECT 1 FROM noel_private.staged_photos s
                             WHERE s.card_key = edit_key AND s.batch = batch_id AND s.id = requested.id)
       ) THEN RETURN '{"error":400}'::jsonb;
    END IF;
    INSERT INTO noel_private.photos (card_key, id, content)
      SELECT card_key, id, content FROM noel_private.staged_photos
       WHERE card_key = edit_key AND batch = batch_id AND id = ANY(selected_ids)
      ON CONFLICT (card_key, id) DO NOTHING;
    DELETE FROM noel_private.photos WHERE card_key = edit_key AND NOT (id = ANY(selected_ids));
    DELETE FROM noel_private.staged_photos WHERE card_key = edit_key AND batch = batch_id;
    UPDATE noel_private.cards SET
      view_token = coalesce(view_token, payload->>'viewToken'),
      published_at = coalesce(published_at, instant),
      edit_until = coalesce(edit_until, to_char(clock_utc + interval '7 days', iso_format)),
      expires_at = coalesce(expires_at, to_char(clock_utc + interval '1 year', iso_format)),
      config = next_config::text, revision = revision + 1
      WHERE edit_hash = edit_key RETURNING * INTO card;
    RETURN to_jsonb(card);
  END
  $operation$;

  -- PostgREST dispatches functions in public. Only this entry point is exposed;
  -- its SQL privileges and its signed request role must both authorize the call.
  CREATE OR REPLACE FUNCTION public.noel_card_rpc(action text, payload jsonb)
  RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
  AS $rpc$
  DECLARE
    claims text := nullif(current_setting('request.jwt.claims', true), '');
    request_role text;
  BEGIN
    IF claims IS NOT NULL THEN
      request_role := (claims::jsonb)->>'role';
    ELSE
      request_role := current_setting('request.jwt.claim.role', true);
    END IF;
    IF request_role IS DISTINCT FROM 'service_role' THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'A service role API key is required.';
    END IF;
    RETURN noel_private.card_operation(action, payload);
  END
  $rpc$;

  REVOKE ALL ON SCHEMA noel_private FROM PUBLIC;
  REVOKE ALL ON noel_private.cards, noel_private.photos, noel_private.staged_photos FROM PUBLIC;
  REVOKE ALL ON FUNCTION noel_private.card_operation(text, jsonb) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.noel_card_rpc(text, jsonb) FROM PUBLIC;
  FOR client_role IN SELECT rolname FROM pg_catalog.pg_roles
      WHERE rolname IN ('anon', 'authenticated', 'service_role') AND rolname <> current_user LOOP
    EXECUTE pg_catalog.format('REVOKE ALL ON SCHEMA noel_private FROM %I', client_role);
    EXECUTE pg_catalog.format('REVOKE ALL ON noel_private.cards, noel_private.photos, noel_private.staged_photos FROM %I', client_role);
    EXECUTE pg_catalog.format('REVOKE ALL ON FUNCTION noel_private.card_operation(text, jsonb) FROM %I', client_role);
    EXECUTE pg_catalog.format('REVOKE ALL ON FUNCTION public.noel_card_rpc(text, jsonb) FROM %I', client_role);
  END LOOP;
  GRANT EXECUTE ON FUNCTION public.noel_card_rpc(text, jsonb) TO service_role;
  PERFORM pg_catalog.pg_notify('pgrst', 'reload schema');
END
$noel_install$;
