# KAI-01: Calendar persistence

The live QA Brand reproduced a success message with no server command. The new
Calendar route delegates to the authenticated publishing service and only shows
success for the persisted state. Calendar requires current-version approval and
a compatible, connected Meta destination. Dragging proposes a new time in the
drawer; it does not change the queue until confirmed. Manual scheduling time is
explicitly UTC. Historical calendar anchoring is tracked separately in KAI-04.

Moves compare the previously observed state and time with the stored command
and preserve its ID, destination, approval and version. Moves cannot change a
job claimed by the worker. Cancellation compares the observed time and cannot
cancel a dispatch in progress. A cancelled, never-attempted command may be
explicitly requeued without a duplicate. Signed private media is renewed only
for the same approved objects. Instagram video queue changes serialize with
external Reel linking to avoid posting an already-linked draft.

Tests: route validation and service tests; local browser lifecycle with fixture
provider; PostgreSQL integration on a migrated isolated schema for command
persistence, stale-mutation rejection, cross-workspace denial, linked Reel
denial, no early dispatch and one retained command. Release verification must
use the exact commit. Do not schedule a real test post on a customer account
just to smoke test this change.
