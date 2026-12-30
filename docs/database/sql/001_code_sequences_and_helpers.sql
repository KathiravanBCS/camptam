-- =============================================================================
-- 001  Centralised code sequences + reusable helper functions
-- Run first. Everything else depends on it.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- system_code_sequences : one row per entity that owns a unique_code.
-- Has no unique_code itself (it is the code registry).
-- ---------------------------------------------------------------------------
CREATE TABLE system_code_sequences (
    id              BIGINT GENERATED ALWAYS AS IDENTITY,
    entity_name     VARCHAR(100) NOT NULL,   -- table name, e.g. 'users'
    code_prefix     VARCHAR(20)  NOT NULL,   -- e.g. 'USER'
    current_number  BIGINT       NOT NULL DEFAULT 0,
    number_length   INT          NOT NULL DEFAULT 4,
    created_by      BIGINT,
    created_date    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    modified_by     BIGINT,
    modified_date   TIMESTAMPTZ,
    is_deleted      BOOLEAN      NOT NULL DEFAULT FALSE,
    deleted_by      BIGINT,
    deleted_date    TIMESTAMPTZ,
    CONSTRAINT pk_system_code_sequences PRIMARY KEY (id),
    -- Plain (not partial) uniques: an entity name / prefix is never re-assigned,
    -- so an allocated code can never collide with a later one.
    CONSTRAINT uq_system_code_sequences_entity_name UNIQUE (entity_name),
    CONSTRAINT uq_system_code_sequences_code_prefix UNIQUE (code_prefix),
    CONSTRAINT chk_system_code_sequences_prefix   CHECK (code_prefix ~ '^[A-Z]{2,20}$'),
    CONSTRAINT chk_system_code_sequences_number   CHECK (current_number >= 0),
    CONSTRAINT chk_system_code_sequences_length   CHECK (number_length BETWEEN 1 AND 15),
    CONSTRAINT chk_system_code_sequences_soft_delete CHECK (
        (is_deleted AND deleted_date IS NOT NULL) OR (NOT is_deleted AND deleted_by IS NULL AND deleted_date IS NULL))
);

-- ---------------------------------------------------------------------------
-- generate_unique_code(p_entity_name)
--   * single UPDATE ... RETURNING = atomic read-increment under a row lock, so
--     concurrent transactions queue on the row and never get the same number.
--   * runs inside the caller's transaction (see assign_unique_code trigger):
--     if the insert rolls back, the increment rolls back too, so a number that
--     was never committed is never "allocated" and committed numbers are never
--     reused or reset (soft delete never touches the sequence).
--   * LPAD would silently TRUNCATE when the number outgrows number_length, so the
--     number is only padded, never cut.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION generate_unique_code(p_entity_name VARCHAR)
RETURNS VARCHAR
LANGUAGE plpgsql
AS $$
DECLARE
    v_prefix VARCHAR(20);
    v_number BIGINT;
    v_length INT;
BEGIN
    UPDATE system_code_sequences
       SET current_number = current_number + 1
     WHERE entity_name = p_entity_name
       AND is_deleted = FALSE
    RETURNING code_prefix, current_number, number_length
         INTO v_prefix, v_number, v_length;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No active code sequence configured for entity "%" in system_code_sequences', p_entity_name
            USING ERRCODE = 'P0002',
                  HINT = 'Insert a row into system_code_sequences for this entity before inserting records.';
    END IF;

    RETURN v_prefix || CASE WHEN length(v_number::text) >= v_length
                            THEN v_number::text
                            ELSE lpad(v_number::text, v_length, '0') END;
END;
$$;

COMMENT ON FUNCTION generate_unique_code(VARCHAR) IS
 'Atomic, concurrency-safe business-code generator backed by system_code_sequences.';

-- ---------------------------------------------------------------------------
-- Trigger functions shared by every table (attached in 004_triggers.sql)
-- ---------------------------------------------------------------------------

-- Actor of the current transaction. The backend runs
--   SELECT set_config('app.current_user_id', '<id>', true);
-- once per transaction (SET LOCAL). Client-supplied audit values are ignored.
CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS BIGINT
LANGUAGE sql STABLE AS
$$ SELECT NULLIF(current_setting('app.current_user_id', true), '')::BIGINT $$;

-- BEFORE INSERT: assign unique_code. TG_ARGV[0] = entity_name.
-- Whatever the client sent in unique_code is discarded.
CREATE OR REPLACE FUNCTION assign_unique_code() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.unique_code := generate_unique_code(TG_ARGV[0]);
    RETURN NEW;
END;
$$;

-- BEFORE UPDATE: unique_code is immutable.
CREATE OR REPLACE FUNCTION protect_unique_code() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.unique_code IS DISTINCT FROM OLD.unique_code THEN
        RAISE EXCEPTION 'unique_code of %.% is immutable', TG_TABLE_NAME, OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- BEFORE INSERT OR UPDATE: trusted audit + soft-delete columns.
CREATE OR REPLACE FUNCTION set_audit_columns() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_user BIGINT := app_current_user_id();
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.created_by   := v_user;
        NEW.created_date := NOW();
        NEW.modified_by  := NULL;
        NEW.modified_date:= NULL;
        NEW.is_deleted   := FALSE;
        NEW.deleted_by   := NULL;
        NEW.deleted_date := NULL;
        RETURN NEW;
    END IF;

    -- UPDATE
    IF NEW.id IS DISTINCT FROM OLD.id THEN
        RAISE EXCEPTION 'id of %.% is immutable', TG_TABLE_NAME, OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    NEW.created_by   := OLD.created_by;
    NEW.created_date := OLD.created_date;
    NEW.modified_by  := v_user;
    NEW.modified_date:= NOW();

    IF NOT OLD.is_deleted AND NEW.is_deleted THEN          -- soft delete
        NEW.deleted_by   := v_user;
        NEW.deleted_date := NOW();
    ELSIF OLD.is_deleted AND NOT NEW.is_deleted THEN       -- restore
        NEW.deleted_by   := NULL;
        NEW.deleted_date := NULL;
    ELSIF OLD.is_deleted AND NEW.is_deleted THEN           -- edit of a deleted row
        RAISE EXCEPTION 'Row %.% is soft-deleted; restore it before editing', TG_TABLE_NAME, OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    ELSE
        NEW.deleted_by   := NULL;
        NEW.deleted_date := NULL;
    END IF;
    RETURN NEW;
END;
$$;

-- BEFORE DELETE: no physical deletion (rules 12 / 3). Purging under an approved
-- retention policy must be done by a DBA who disables this trigger explicitly.
CREATE OR REPLACE FUNCTION prevent_physical_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Physical DELETE on % is not allowed; soft-delete instead (UPDATE ... SET is_deleted = TRUE)', TG_TABLE_NAME
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

-- Append-only history tables (consent, email events): no UPDATE at all.
CREATE OR REPLACE FUNCTION prevent_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% is append-only; insert a new row instead of updating', TG_TABLE_NAME
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

-- system_code_sequences guard: a configuration that has issued codes can never be
-- deleted, renamed, re-prefixed, shortened or rewound.
CREATE OR REPLACE FUNCTION protect_used_code_sequence() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.current_number > 0 THEN
        IF NEW.is_deleted
           OR NEW.entity_name  IS DISTINCT FROM OLD.entity_name
           OR NEW.code_prefix  IS DISTINCT FROM OLD.code_prefix
           OR NEW.current_number < OLD.current_number
           OR NEW.number_length  < OLD.number_length THEN
            RAISE EXCEPTION 'Code sequence "%" has already issued codes (current_number = %) and cannot be deleted, renamed, re-prefixed, shortened or rewound',
                OLD.entity_name, OLD.current_number
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

-- Helper used by 004_triggers.sql to attach the standard trigger set.
CREATE OR REPLACE FUNCTION apply_standard_triggers(p_table REGCLASS, p_has_code BOOLEAN)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    v_name TEXT := (SELECT relname FROM pg_class WHERE oid = p_table);
BEGIN
    IF p_has_code THEN
        EXECUTE format('CREATE TRIGGER trg_%1$s_10_unique_code BEFORE INSERT ON %2$s
                        FOR EACH ROW EXECUTE FUNCTION assign_unique_code(%3$L)', v_name, p_table, v_name);
        EXECUTE format('CREATE TRIGGER trg_%1$s_11_protect_code BEFORE UPDATE ON %2$s
                        FOR EACH ROW EXECUTE FUNCTION protect_unique_code()', v_name, p_table);
    END IF;
    EXECUTE format('CREATE TRIGGER trg_%1$s_20_audit BEFORE INSERT OR UPDATE ON %2$s
                    FOR EACH ROW EXECUTE FUNCTION set_audit_columns()', v_name, p_table);
    EXECUTE format('CREATE TRIGGER trg_%1$s_90_no_delete BEFORE DELETE ON %2$s
                    FOR EACH ROW EXECUTE FUNCTION prevent_physical_delete()', v_name, p_table);
END;
$$;
