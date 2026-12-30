#!/usr/bin/env bash
# Verifies the mandatory standards (run on a SCRATCH database that already has 001-006 applied:
# it leaves 400 test rows in system_permissions from the concurrency check).
# Usage: PGHOST=... PGPORT=... PGUSER=... ./verify.sh <dbname>
set -u
DB=${1:?db name}; P="psql -d $DB -X -q -v ON_ERROR_STOP=0 -At"
pass=0; fail=0
expect_err() { # name, sql, expected-substring
  out=$($P -c "$2" 2>&1 >/dev/null); if echo "$out" | grep -qi "$3"; then echo "PASS  $1"; pass=$((pass+1)); else echo "FAIL  $1 -> $out"; fail=$((fail+1)); fi; }
expect_err "physical delete blocked"       "BEGIN; INSERT INTO system_roles(role_name) VALUES ('tmp_a'); DELETE FROM system_roles WHERE role_name='tmp_a'; ROLLBACK;" "Physical DELETE"
expect_err "missing sequence raises"       "SELECT generate_unique_code('no_such_entity');" "No active code sequence"
expect_err "used sequence cannot be soft-deleted" "UPDATE system_code_sequences SET is_deleted=TRUE WHERE entity_name='system_roles';" "already issued codes"
expect_err "used sequence cannot be rewound"      "UPDATE system_code_sequences SET current_number=0 WHERE entity_name='system_roles';" "already issued codes"
expect_err "unique_code immutable"         "UPDATE system_roles SET unique_code='HACK0001' WHERE role_name='owner';" "immutable"
expect_err "duplicate active email blocked" "BEGIN; INSERT INTO users(first_name,email,password_hash) VALUES ('a','dup@x.io','h'),('b','DUP@x.io','h'); ROLLBACK;" "uq_users_email_active"
expect_err "consent is append-only"        "BEGIN; INSERT INTO users(first_name,email,password_hash) VALUES ('a','c@x.io','h'); INSERT INTO organizations(name,slug) VALUES ('o','o1'); INSERT INTO contacts(organization_id,email) SELECT id,'k@x.io' FROM organizations; INSERT INTO contact_consent(organization_id,contact_id,consent_status) SELECT organization_id,id,'granted' FROM contacts; UPDATE contact_consent SET consent_status='withdrawn'; ROLLBACK;" "append-only"
expect_err "cross-tenant FK rejected"      "BEGIN; INSERT INTO organizations(name,slug) VALUES ('o','t1'),('o','t2'); INSERT INTO contacts(organization_id,email) SELECT id,'k@x.io' FROM organizations WHERE slug='t1'; INSERT INTO contact_lists(organization_id,list_name) SELECT id,'L' FROM organizations WHERE slug='t2'; INSERT INTO contact_list_members(organization_id,contact_list_id,contact_id) SELECT l.organization_id,l.id,c.id FROM contact_lists l, contacts c; ROLLBACK;" "fk_clm_contact"
expect_err "second default connection blocked" "BEGIN; INSERT INTO organizations(name,slug) VALUES ('o','d1'); INSERT INTO organization_provider_connections(organization_id,provider_id,connection_name,credentials_encrypted,is_default) SELECT o.id,p.id,n,'x',TRUE FROM organizations o, email_providers p, (VALUES ('a'),('b')) v(n) WHERE p.provider_code='brevo'; ROLLBACK;" "uq_opc_one_default_per_org"
expect_err "client-supplied code ignored (no collision error, code from sequence)" "BEGIN; INSERT INTO system_roles(unique_code,role_name) VALUES ('ROLE0001','tmp_b'); SELECT CASE WHEN (SELECT unique_code FROM system_roles WHERE role_name='tmp_b')='ROLE0001' THEN 'x' ELSE 'ok' END; ROLLBACK;" "^$"
# rollback does not burn / reuse committed numbers
before=$($P -c "SELECT current_number FROM system_code_sequences WHERE entity_name='system_roles'")
$P -c "BEGIN; INSERT INTO system_roles(role_name) VALUES ('tmp_c'); ROLLBACK;" >/dev/null 2>&1
after=$($P -c "SELECT current_number FROM system_code_sequences WHERE entity_name='system_roles'")
[ "$before" = "$after" ] && { echo "PASS  rolled-back insert does not consume a committed number"; pass=$((pass+1)); } || { echo "FAIL  rollback consumed number"; fail=$((fail+1)); }
# concurrency: 8 workers x 50 inserts, expect 400 distinct codes, no gaps
$P -c "CREATE TEMP TABLE _x(i int)" >/dev/null 2>&1
for w in 1 2 3 4 5 6 7 8; do
  ( for i in $(seq 1 50); do $P -c "INSERT INTO system_permissions(permission_code,permission_name) VALUES ('cc$w.p$i','t')" >/dev/null 2>&1; done ) &
done; wait
r=$($P -c "SELECT count(*)||'/'||count(DISTINCT unique_code)||'/'||(max(substr(unique_code,5)::int)-min(substr(unique_code,5)::int)+1) FROM system_permissions WHERE permission_code LIKE 'cc%'")
[ "$r" = "400/400/400" ] && { echo "PASS  concurrency: 400 rows, 400 distinct codes, contiguous ($r)"; pass=$((pass+1)); } || { echo "FAIL  concurrency $r"; fail=$((fail+1)); }
echo "passed=$pass failed=$fail"; [ $fail -eq 0 ]
