#!/bin/sh
set -eu

baseline=${1:?Pass the original schema-only SQL file, not a connection string}
test -f "$baseline"
id=$(docker run --rm -d --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine)
trap 'docker rm -f "$id" >/dev/null' EXIT

for attempt in 1 2 3 4 5 6 7 8 9 10; do
  if docker exec "$id" pg_isready -q -h 127.0.0.1 -U postgres; then break; fi
  sleep 1
done
for file in tests/phase-1-fixture.sql "$baseline" \
  supabase/migrations/20261231000100_phase_1_access.sql tests/phase-1-policies.sql; do
  docker exec -i "$id" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres < "$file"
done
printf 'Phase 1 policy assertions passed on disposable Postgres.\n'
if [ "${2:-}" = "--roster" ]; then
  for file in supabase/migrations/20261231000200_phase_2_roster.sql tests/phase-2-policies.sql; do
    docker exec -i "$id" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres < "$file"
  done
  printf 'Phase 2 roster assertions passed on disposable Postgres.\n'
  for file in supabase/migrations/20261231000300_phase_2_private_master.sql tests/phase-2-private.sql; do
    docker exec -i "$id" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres < "$file"
  done
  printf 'Phase 2 protected master assertions passed on disposable Postgres.\n'
  for file in supabase/migrations/20261231000400_phase_3_lifecycle.sql tests/phase-3-lifecycle.sql; do
    docker exec -i "$id" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres < "$file"
  done
  printf 'Phase 3 lifecycle assertions passed on disposable Postgres.\n'
  for file in supabase/migrations/20261231000500_phase_3_private_media.sql tests/phase-3-private-media.sql; do
    docker exec -i "$id" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres < "$file"
  done
  printf 'Phase 3 private media assertions passed on disposable Postgres.\n'
  for file in supabase/migrations/20261231000600_phase_4_saved_leave.sql tests/phase-4-saved-leave.sql; do
    docker exec -i "$id" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres < "$file"
  done
  printf 'Phase 4 saved leave assertions passed on disposable Postgres.\n'
  for file in supabase/migrations/20261231000700_phase_5_daily_attendance.sql tests/phase-5-attendance.sql; do
    docker exec -i "$id" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres < "$file"
  done
  printf 'Phase 5 daily attendance assertions passed on disposable Postgres.\n'
  for file in supabase/migrations/20261231000800_phase_6_attendance_closeout.sql tests/phase-6-attendance-closeout.sql; do
    docker exec -i "$id" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres < "$file"
  done
  printf 'Phase 6 attendance closeout assertions passed on disposable Postgres.\n'
  for file in supabase/migrations/20261231000900_phase_7_attendance_grid.sql tests/phase-7-attendance-grid.sql; do
    docker exec -i "$id" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres < "$file"
  done
  printf 'Phase 7 attendance grid assertions passed on disposable Postgres.\n'
  for file in supabase/migrations/20261231001000_phase_8_shift_scheduling.sql tests/phase-8-shift-scheduling.sql; do
    docker exec -i "$id" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres < "$file"
  done
  printf 'Phase 8 shift scheduling assertions passed on disposable Postgres.\n'
  for file in supabase/migrations/20261231001100_phase_9_saved_overtime.sql tests/phase-9-saved-overtime.sql; do
    docker exec -i "$id" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres < "$file"
  done
  printf 'Phase 9 saved overtime assertions passed on disposable Postgres.\n'
  for file in supabase/migrations/20261231001200_phase_10_comp_off.sql tests/phase-10-comp-off.sql; do
    docker exec -i "$id" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres < "$file"
  done
  printf 'Phase 10 comp-off assertions passed on disposable Postgres.\n'
  for file in supabase/migrations/20261231001300_phase_11_comp_off_redemption.sql tests/phase-11-comp-off-redemption.sql; do
    docker exec -i "$id" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres < "$file"
  done
  printf 'Phase 11 comp-off redemption assertions passed on disposable Postgres.\n'
fi
