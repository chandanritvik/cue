#!/usr/bin/env bash
# End-to-end API smoke test against a disposable Cue instance.
# Usage: BASE_URL=http://127.0.0.1:8090 ./scripts/smoke-test.sh
set -euo pipefail

BASE="${BASE_URL:-http://127.0.0.1:8080}"
JAR="$(mktemp)"
PARTICIPANT=""
cleanup() { rm -f "$JAR" "$JAR.tmp"; }
trap cleanup EXIT

step() { printf '\n\033[1m▸ %s\033[0m\n' "$1"; }
json() { jq -e "$1" > /dev/null /dev/stdin; }

post() { curl -sS -b "$JAR" -c "$JAR" -X POST -H 'content-type: application/json' -d "$2" "$BASE$1"; }
patch() { curl -sS -b "$JAR" -c "$JAR" -X PATCH -H 'content-type: application/json' -d "$2" "$BASE$1"; }
get() { curl -sS -b "$JAR" -c "$JAR" "$BASE$1"; }

step "Health"
get /api/health | jq -e '.ok == true' > /dev/null
echo "ok"

step "First-run setup"
STATUS="$(get /api/auth/status)"
if [ "$(echo "$STATUS" | jq -r .needsSetup)" = "true" ]; then
  post /api/auth/setup '{"name":"Smoke Admin","email":"smoke@example.com","password":"smoke-test-1234"}' \
    | jq -e '.user.email == "smoke@example.com"' > /dev/null
  echo "admin created"
else
  post /api/auth/login '{"email":"smoke@example.com","password":"smoke-test-1234"}' \
    | jq -e '.user.email == "smoke@example.com"' > /dev/null
  echo "signed in"
fi

step "Create a test"
TEST_JSON="$(post /api/tests '{"title":"Smoke usability test"}')"
TEST_ID="$(echo "$TEST_JSON" | jq -r .test.id)"
TOKEN="$(echo "$TEST_JSON" | jq -r .test.publicToken)"
STEP_ID="$(echo "$TEST_JSON" | jq -r '.test.steps[] | select(.kind=="task") | .id' | head -1)"
QUESTION_ID="$(echo "$TEST_JSON" | jq -r '.test.steps[] | select(.kind=="question") | .id' | head -1)"
echo "test $TEST_ID with steps $STEP_ID / $QUESTION_ID"

step "Publish"
patch "/api/tests/$TEST_ID" '{"status":"live"}' | jq -e '.test.status == "live"' > /dev/null
echo "live"

step "Public test payload"
PUBLIC="$(get "/api/public/tests/$TOKEN")"
echo "$PUBLIC" | jq -e '.test.steps | length == 2' > /dev/null
echo "two steps visible"

step "Join as participant"
JOIN="$(post "/api/public/tests/$TOKEN/participants" '{"consent":true,"recordingConsent":true}')"
PARTICIPANT="$(echo "$JOIN" | jq -r .participant.id)"
PTOKEN="$(echo "$JOIN" | jq -r .participantToken)"
AUTH=(-H "x-participant-token: $PTOKEN")

step "Run task"
curl -sS "${AUTH[@]}" -X POST "$BASE/api/public/participants/$PARTICIPANT/steps/$STEP_ID/start" | jq -e '.startedAt' > /dev/null
curl -sS "${AUTH[@]}" -X POST -H 'content-type: application/json' \
  -d '{"outcome":"completed","ease":6}' \
  "$BASE/api/public/participants/$PARTICIPANT/steps/$STEP_ID/finish" | jq -e '.durationMs >= 0' > /dev/null
echo "task completed"

step "Answer question"
curl -sS "${AUTH[@]}" -X POST "$BASE/api/public/participants/$PARTICIPANT/steps/$QUESTION_ID/start" > /dev/null
curl -sS "${AUTH[@]}" -X POST -H 'content-type: application/json' \
  -d '{"outcome":"completed","answer":5}' \
  "$BASE/api/public/participants/$PARTICIPANT/steps/$QUESTION_ID/finish" | jq -e '.durationMs >= 0' > /dev/null
echo "question answered"

step "Interaction events"
curl -sS "${AUTH[@]}" -X POST -H 'content-type: application/json' \
  -d '{"events":[{"stepId":null,"atMs":1200,"type":"dead_click","data":{"tag":"div"}},{"atMs":1500,"type":"tab_hidden"},{"atMs":2200,"type":"scroll_depth","data":{"depth":50}}]}' \
  "$BASE/api/public/participants/$PARTICIPANT/events" | jq -e '.accepted == 3' > /dev/null
echo "events stored"

step "Chunked recording upload"
curl -sS "${AUTH[@]}" -X POST -H 'content-type: application/json' \
  -d '{"mime":"video/webm;codecs=vp9,opus","offsetMs":0}' \
  "$BASE/api/public/participants/$PARTICIPANT/recording/start" | jq -e '.nextSeq == 0' > /dev/null
head -c 4096 /dev/zero | curl -sS "${AUTH[@]}" -X POST --data-binary @- \
  -H 'content-type: application/octet-stream' \
  "$BASE/api/public/participants/$PARTICIPANT/recording/chunk?seq=0" | jq -e '.received == 1' > /dev/null
curl -sS "${AUTH[@]}" -X POST -H 'content-type: application/json' -d '{"durationMs":5000}' \
  "$BASE/api/public/participants/$PARTICIPANT/recording/finish" | jq -e '.bytes == 4096' > /dev/null
echo "recording ready"

step "Complete session"
curl -sS "${AUTH[@]}" -X POST -H 'content-type: application/json' -d '{}' \
  "$BASE/api/public/participants/$PARTICIPANT/complete" | jq -e '.ok == true' > /dev/null
echo "completed"

step "Review session"
SESSION="$(get "/api/sessions/$PARTICIPANT")"
echo "$SESSION" | jq -e '.events | length == 3' > /dev/null
echo "$SESSION" | jq -e '.recording.status == "ready"' > /dev/null
echo "$SESSION" | jq -e '.stepRuns | length == 2' > /dev/null
echo "$SESSION" | jq -e '.answers | length == 1' > /dev/null
echo "detail, events, answers and recording present"

step "Recording range request"
CODE="$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR" -H 'range: bytes=0-99' "$BASE/api/sessions/$PARTICIPANT/recording")"
[ "$CODE" = "206" ] || { echo "expected 206, got $CODE"; exit 1; }
echo "range served"

step "Notes"
NOTE_ID="$(curl -sS -b "$JAR" -X POST -H 'content-type: application/json' -d '{"body":"Confused by the label","atMs":2000}' \
  "$BASE/api/sessions/$PARTICIPANT/notes" | jq -r .note.id)"
[ -n "$NOTE_ID" ] && [ "$NOTE_ID" != "null" ]
echo "note added"

step "Computed report"
REPORT="$(get "/api/tests/$TEST_ID/report")"
echo "$REPORT" | jq -e '.report.totals.participants == 1' > /dev/null
echo "$REPORT" | jq -e '.report.totals.completionRate == 100' > /dev/null
echo "$REPORT" | jq -e '.report.steps[0].averageEase == 6' > /dev/null
echo "$REPORT" | jq -e '.report.questions[0].average == 5' > /dev/null
echo "metrics correct"

step "CSV exports"
curl -sS -b "$JAR" "$BASE/api/tests/$TEST_ID/export.csv" | head -1 | grep -q 'session_id'
curl -sS -b "$JAR" "$BASE/api/tests/$TEST_ID/export.csv?type=tasks" | head -1 | grep -q 'completion_rate'
echo "csv ok"

step "Share a public report"
SHARE_URL="$(curl -sS -b "$JAR" -X POST "$BASE/api/tests/$TEST_ID/report/share" | jq -r .url)"
SHARE_TOKEN="${SHARE_URL##*/}"
curl -sS "$BASE/api/public/reports/$SHARE_TOKEN" | jq -e '.report.totals.participants == 1' > /dev/null
echo "public report reachable"

step "Settings + AI guard"
get /api/settings | jq -e '.settings.workspaceName == "Cue"' > /dev/null
CODE="$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR" -X POST "$BASE/api/tests/$TEST_ID/report/ai")"
[ "$CODE" = "400" ] || { echo "expected 400 for unconfigured AI, got $CODE"; exit 1; }
echo "AI correctly requires configuration"

step "Draft tests are not public"
patch "/api/tests/$TEST_ID" '{"status":"draft"}' > /dev/null
CODE="$(curl -sS -o /dev/null -w '%{http_code}' "$BASE/api/public/tests/$TOKEN")"
[ "$CODE" = "404" ] || { echo "expected 404, got $CODE"; exit 1; }
echo "draft hidden"

printf '\n\033[32mAll smoke checks passed.\033[0m\n'
