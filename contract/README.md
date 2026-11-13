# Course Publishing Protocol, version 2.7

How the course editor publishes courses to a host platform. The editor owns this
contract; a host implements it in whatever stack it uses (Next.js, FastAPI, …).
The editor contains no host-specific code, and a host needs no editor code.

| File | What it is |
|---|---|
| `README.md` | This specification |
| `openapi.yaml` | The same endpoints as OpenAPI 3.1 |
| `schemas/*.schema.json` | JSON Schema (2020-12) for every message, generated from `lib/protocol/wire.ts` |
| `fixtures/signing.json` | Test vectors for request and event signing (example Ed25519 keys) |
| `fixtures/launch.json` | A launch token and its parts, for checking a host's token code |
| `fixtures/course-package.json` | An example course package |

The source of truth is `lib/protocol/wire.ts` (messages) and
`lib/protocol/signing.ts` (signatures). `npm run contract:generate` rewrites the
generated files and `npm run contract:check` fails when they are stale.
`npm run verify-host` checks a running host against this document (see
[Conformance](#conformance)).

**Changes in 2.7:** `DELETE /v1/courses/{id}` names the person deleting, as `?actor=<host user id>`
(covered by the signature, like the 2.6 reads), and a host checks they may change that course. A host
without the query still gets the same deletes from an older editor, so a 2.7 host that insists on it
(answering `400 invalid_request`) makes older editors unable to delete until they are updated; publishing
is unaffected. No new field in the package. See [Who](#who) for the per-course check hosts should make.
Also in 2.7, without a wire change: an existing course stays in the organizations it is in (`course.organization`
links only a new course; [Organization](#put-organization)), and `course.access_mode` is applied only when sent by an
admin of that organization or a platform admin, never while a live course's save waits ([Access mode](#access-mode)).

**Changes in 2.6:** an admin can open **any course on the host in the editor**, however it was made
(the host's own admin, a bulk import, a script writing to its database). Two read-only endpoints
([Courses on the host](#courses-on-the-host)) give the editor a course as the host has it; the launch
token can name a course to open (`open_course`); and a copy taken from the host carries the host's `version`
stamp, which the editor sends back as `course.base_version` so a publish never overwrites a change made on the
host in the meantime (409). All of it is additive and advertised by `capabilities.adopt`, so either side can be
upgraded first.

**Changes in 2.5:** no new field. The block type `workplace_scenario` (a *personalized* block) is
now authorable, so a host that accepts it lists it in `content.block_types`, and an editor sends
lessons that contain it only to a host that does (see [Personalized blocks](#personalized-blocks)).
A block carries the author's `component_prompt` and `metadata_fields`; the text learners read
(`data.generated`) belongs to the host and is never sent by an editor. A host or editor on 2.4 is
unaffected: a 2.4 host doesn't list the type, so a 2.5 editor keeps those lessons at their last
published version and warns.

**Changes in 2.4:** `course.access_mode` (`sponsored` or `individual`) says whether the
organization sponsors the course, so its members enroll without purchasing (see
[Access mode](#access-mode)). It is optional; a package without it leaves the host's setting
as it is, so either side can be upgraded first. `course.placement_size` (integer 1 to 50, or
`null`) is how many placement questions a learner is asked per level, drawn at random from the
level's bank (see [Placement size](#placement-size)); also optional.

**Changes in 2.3:** `course.metadata` carries what a learner picks when they start the
course (see [Learner choices](#learner-choices)). It is optional; a package without
it leaves the host's metadata as it is, so either side can be upgraded first.

**Changes in 2.2:** review has two stages, so the package's `review.status`
gains `published`. Before 2.2 `approved` meant live; from 2.2 `approved` means
*passed the organization's review, waiting for the platform* (not live) and
`published` means live. A host reads `approved` in a package older than 2.2 as
`published`, so a host can be upgraded before its editor. Each launch token
organization may carry `review_trusted` (boolean, default false): the host
trusts that organization's admin approval to publish on its own. The host
checks it again when an organization admin sends `published`, and refuses when
the organization isn't trusted (403). Only platform admins (`staff`) change it,
on the host. Platform admins also review personal-workspace courses; they need
no organization membership to open the editor. Organizations may also have
**departments** (flat, no nesting): each launch token organization may list
`departments`, and a package's `course.department` names the one a course
belongs to (see [Launch](#launch-sign-in) and
[PUT course](#put-v1coursescourse_id)). Both are optional: a 2.1 host ignores
them, and an older host's token simply has none.

**Changes in 2.1:** each package level may carry `placement`, the level's
bank of multiple-choice placement questions (see
[Placement](#put-v1coursescourse_id)). Optional: 2.0 hosts may ignore it, and
hosts treat a missing `placement` as "unchanged".

**Changes in 2.0 (breaking):** no more shared secret. Each side has its own
Ed25519 key pair and publishes only its public keys as a JWKS (see
[Keys](#keys)): the editor at `/.well-known/jwks.json`, the host at
`GET /v1/jwks`. Request signatures (`X-Signature-*`) and launch tokens (`v2.…`)
are Ed25519. Rotating a key is done by each side alone, and rotating the
host's key signs every editor user out. New: host → editor
[events](#events) (`user.access_changed` ends a user's sessions), the
package's `course.organization`, and `host.logout_url` / `host.sign_in_url` in
the manifest (signing out of the editor signs out of the host).

**Changes in 1.2:** launch tokens may list the user's organizations (`orgs`)
and say whether they're a platform admin (`staff`). The editor gives each
organization its own workspace, so courses are kept apart per organization.
Both claims are optional: a 1.1 token still works (see [Launch](#launch-sign-in)).
The publishing endpoints are unchanged.

**Changes in 1.1:** launch tokens (sign-in through the host), `host.launch_url`
in the manifest, and hosts checking the publishing `actor`. An editor connected
to a host signs people in only through that host, so the host must issue launch
tokens; the publishing endpoints are unchanged from 1.0.

## Overview

```
editor                                   host (base URL = PLATFORM_URL)
  │  GET  /v1/manifest                     what the host speaks and supports
  │  GET  /v1/assets/{sha256}              does the host have this file?
  │  PUT  /v1/assets/{sha256}              store this file
  │  PUT  /v1/courses/{course_id}          make the course look exactly like this
  │  DELETE /v1/courses/{course_id}?actor=  remove the course (2.7: on behalf of this user)
```

Design rules:

1. **One publish is one request.** The editor sends the whole course; the host
   applies it **in one transaction**. A publish either happens completely or
   not at all.
2. **Editor ids are the identity.** Courses, modules and lessons are identified
   by the editor's UUIDs. The host keeps the mapping to its own ids. The editor
   never sees host ids, so it keeps no link files.
3. **Every request is idempotent.** Sending the same package twice gives the
   same result. That makes retries and signature replays harmless.
4. **Each side keeps its own vocabulary.** The package uses the editor's terms
   (review statuses, level keys). The host maps them onto its own model and
   enforces its own rules (unique titles, publish gates), answering in protocol
   terms (problem codes with paths into the package).

All bodies are JSON (UTF-8) except asset uploads. Unknown fields must be
ignored by both sides (forward compatibility).

## Versioning

`protocol` is `major.minor`. Minor versions only add optional fields or
endpoints; a host accepts any package with a major it supports and answers
`422 unsupported_protocol` otherwise. The editor reads the host's version from
the manifest and refuses to publish to a different major.

## Keys

Nothing secret is shared between the editor and a host. Each has its **own**
Ed25519 key pair, keeps the private key to itself, and publishes the public
keys as a JWKS (RFC 7517), unauthenticated:

| Side | Signs | Publishes its public keys at | The other side fetches them from |
|---|---|---|---|
| Editor | publish requests | `GET /.well-known/jwks.json` | the host: `<editor URL>/.well-known/jwks.json` |
| Host | launch tokens, events | `GET /v1/jwks` (under the protocol base URL) | the editor: `PLATFORM_JWKS_URL`, default `<PLATFORM_URL>/v1/jwks` |

```json
{ "keys": [ { "kty": "OKP", "crv": "Ed25519", "kid": "inara-2026-10", "x": "…", "alg": "EdDSA", "use": "sig" } ] }
```

- Each signature names its key (`kid`). The receiver looks it up in the
  sender's JWKS, which it caches for **60 seconds** and refetches early (at most
  every 10 s) for an unknown `kid`. If the JWKS can't be fetched, a copy up to
  10 minutes old is still used; after that nothing is trusted.
- **Rotation** is done by one side alone: put a new private key first (it
  signs from now on), deploy, then drop the old one. Its public key leaves the
  JWKS and nothing signed with it is accepted any more, within about a minute.
  Keep both published while the other side might still hold requests signed
  with the old key, if that matters.
- **Rotating the host's key signs every editor user out:** each editor session
  remembers which host key signed its launch (see [Sessions](#sessions)).
- Make keys with `npm run keys:generate` (editor) or the host's equivalent.

## Authentication

Every request from the editor to the host is signed with the editor's
private key. Every event from the host to the editor is signed with the
host's. Same headers either way:

| Header | Value |
|---|---|
| `X-Signature-Key-Id` | the signing key's `kid` |
| `X-Signature-Timestamp` | unix time in seconds when it was signed |
| `X-Signature` | `v2=` + base64url Ed25519 signature of string-to-sign |

```
string-to-sign = context ".v2" "\n" timestamp "\n" METHOD "\n" path-and-query "\n" hex(SHA-256(body))
context        = "course-editor-request"   editor → host
               | "course-editor-event"     host → editor
```

- The context makes one kind of signature unusable as another.
- `METHOD` is upper case. `path-and-query` is the request target exactly as
  sent, e.g. `/api/integrations/course-editor/v1/courses/7f72…?x=1`. If a proxy
  rewrites paths, verify against the path the sender used.
- `body` is the raw bytes sent (empty for GET and DELETE).
- The receiver rejects a timestamp more than **300 seconds** from its clock, a
  `kid` not in the sender's JWKS, a version other than `v2`, or a signature
  that doesn't verify. Answer: `401 unauthenticated`.
- Use HTTPS (the editor refuses plain HTTP except to localhost).

No nonce store is needed: within the 300 s window a captured request could be
replayed, but every request and event is read-only or idempotent, so a replay
changes nothing.

Check an implementation against `fixtures/signing.json`.

<a id="who"></a>**Who.** The signature authenticates the editor installation. The package's `actor`
is the person who triggered the publish: the `sub` (with name and email) of the
launch token they signed in with, so it is the host's own user id. Hosts
**should** check it on every publish, not just trust the editor: the actor must
still be allowed to create courses, and only reviewers may move a course into
`approved`, `published`, `rejected` or `changes_requested` (saving a course that
is already in that state isn't a new decision). Reviewers are an admin of the
course's own organization (the organization stage) and platform admins (either
stage; the only reviewers of a personal-workspace course). `published` from an
organization admin is only valid when the organization is trusted on the host
right now. Refuse with `403 forbidden`.

*Since 2.7, hosts should also check the actor against the course itself.* The role check says the person may
use the editor, not that this course is theirs: a creator of one organization must not be able to publish
over, take down (`review.status = unpublished`) or delete a course of another. When a course already
exists, accept the actor only if they are a platform admin, or belong (as creator or admin) to an
organization the course is linked to. A host that records who wrote each course can be stricter, and
should be: the editor enforces the author, co-owner and reviewer rules itself, but that is the only line of
defence while the host doesn't. A new course needs no such check. `DELETE` has no body, so its actor comes
from `?actor=`; refuse a request without one.

*A live course is stricter still.* Taking a live course down (a package that moves it off `published`:
`unpublished`, `rejected`, `changes_requested`) or deleting it should be the decision of a platform admin
only, whatever organization it is linked to. The editor makes that a request: the course's author, a
co-owner or an organization admin asks, a platform admin approves, and the approval reaches the host as
that admin's own request. A live course that belongs to no organization but the host's default one (the
platform's own public courses) should be changed by a platform admin alone. And what learners see only
changes by a reviewer's publish: a creator's package for a live course, even one sent as `published`,
should wait (apply nothing, not even organization links or access mode), as a draft's does.

## Launch (sign-in)

The editor has no accounts of its own. People sign in on the host and open the
editor from there; the host decides **who may use it, in which organizations,
and with which role** (`admin` reviews and decides, `creator` writes and
submits). The editor keeps courses in workspaces: one personal workspace per
person, and one per organization the token lists.

```
host (user already signed in)                 editor
  │ checks the user may use the editor
  │ mints a launch token (≤ 60 s, single use)
  │ browser POSTs it ────────────────────────▶ POST /launch  (form field `token`)
  │                                              verifies against the host's JWKS,
  │                                              remembers jti, records the user's
  │                                              workspaces, starts a session,
  │                                              303 → /admin (reviewers) or /dashboard
```

```
token   = "v2." + b64url(payload) + "." + b64url(Ed25519(host private key, "course-editor-launch.v2." + b64url(payload)))
payload = {"v":2, "kid", "iss", "aud":"course-editor", "sub", "email", "name",
           "role":"admin"|"creator", "orgs"?, "staff"?, "open_course"?, "iat", "exp", "jti"}
orgs    = [{"id": "<organization id>", "name": "<display name>", "role": "admin"|"creator",
            "review_trusted"?: boolean,                       // 2.2
            "departments"?: [{"id", "name", "role": "member"|"manager"|null}, …]}, …]  // 2.2
```

**Organizations (1.2).** `orgs` lists every organization in which the user is
an `admin` or `creator` (at most 200, ids unique). `staff` is `true` for the
platform's own admins. With `orgs` present the editor:

- gives each organization a workspace (by `id`; `name` is shown and kept up to
  date). Creators there write their own courses; its admins see and review all
  of its courses.
- **replaces** the user's organizations with the list: an organization missing
  from it is one they left, and they lose its workspace, and its courses, at
  this launch.
- lets `staff` review courses in personal workspaces (what a host's admins did
  in 1.1).

**Departments (2.2).** `orgs[].departments` lists the user's departments in
that organization (at most 200, ids unique), with their `role` in each:
`member`, or `manager`, who sees and shares the department's courses (never
approves them). For an organization **admin** the host lists *all* of the
organization's departments, giving `role: null` for those the admin isn't in,
so the editor knows which exist and which courses may be assigned to them. The
list replaces what the editor had for that organization at this launch: a
department an admin's list no longer has is gone (its courses go back to the
whole organization), and for everyone else a department missing from their list
is one they no longer belong to. Absent `departments` leaves them as they were.

Without `orgs` (a 1.1 host) the user has only their personal workspace, and
`role: "admin"` makes them staff. Keep sending `role` (admin of any
organization) for editors older than 1.2.

- Signed with the **host's** key; `kid` names it and the editor checks it
  against the host's JWKS. The editor can verify tokens but never make one.
  The `course-editor-launch.v2.` prefix keeps a launch signature from ever
  passing as a request or event signature.
- `sub` is the host's stable user id. It becomes the editor's user id: the
  owner of the courses that person creates, and the `actor` of their publishes.
- The editor refuses a token whose `kid` isn't in the host's JWKS, a bad signature, `exp - iat`
  over 300 s, `iat` more than 60 s in the future, an expired one, or a `jti` it
  has seen. Hosts should use a 60-second lifetime.
- Send it as a form POST (a self-submitting form), never in a URL, so it stays
  out of history, logs and referrers. Don't cache or frame the page.
- `GET /v1/manifest` may give `host.launch_url` (where a person opens the
  editor signed in), `host.logout_url` (where the editor sends people who sign
  out, so the host session ends too) and `host.sign_in_url` (linked after
  signing out of both).
- Changing someone's role or organizations on the host: the host sends a
  `user.access_changed` [event](#events), which ends their editor sessions, so
  their next click asks them to sign in again and the new launch carries the
  new access.

## Sessions

After a launch the editor keeps its own session (a random token in an
`HttpOnly` cookie; only its SHA-256 is stored). A session ends when the user
signs out, after **8 hours**, after **30 minutes** unused, when the host sends
`user.access_changed` for the user, or when the host key that signed its launch
leaves the host's JWKS (rotation). The person then opens the editor from the
host again.

## Events

The host tells the editor about changes it must act on:

```
POST <editor URL>/api/platform/events     signed with the HOST's key, context "course-editor-event"
{ "type": "user.access_changed", "sub": "<the user's id on the host>" }
```

| Type | When the host sends it | What the editor does |
|---|---|---|
| `user.access_changed` | The user's role or organizations changed, or the user was deleted | Ends all of the user's sessions. Answer `200 {"ok":true,"ended":N}` |

Unknown types are answered `200 {"ok":true,"ignored":"<type>"}`, so hosts can
send new types before editors know them. A bad or missing signature gets
`401`. Events are idempotent; hosts should retry on 5xx and network errors.

Check an implementation against `fixtures/launch.json`.

## GET /v1/manifest

What the host speaks and supports. The editor caches it for a few minutes.

```json
{
  "protocol": "1.0",
  "host": { "name": "inara-next", "version": "2026.10", "launch_url": "https://host/course-editor/launch" },
  "capabilities": {
    "assets": { "max_bytes": 10485760, "content_types": ["image/png", "image/jpeg", "image/gif", "image/webp"] },
    "delete": true,
    "preview": false
  },
  "content": { "block_types": ["rich_text", "image", "mcq", "…"] },
  "max_package_bytes": 10485760
}
```

- `capabilities.assets: null` means the host can't store files. The editor then
  links images from its own public address (`EDITOR_PUBLIC_URL`).
- `capabilities.delete: false` means the host keeps courses the editor deletes.
- `content.block_types`: lessons using any other block type are not sent
  (the editor sends `content: null` for them and warns the author).

Schema: `schemas/manifest.schema.json`.

## Assets

Images are content-addressed: an asset's id is the lower-case hex SHA-256 of
its bytes.

**GET /v1/assets/{sha256}** → `200 {"id", "url"}` if the host has it, `404` if
not.

**PUT /v1/assets/{sha256}** with the raw bytes as the body and their
`Content-Type` → `200` or `201 {"id", "url"}`. The host checks that the bytes
hash to the id (`400 invalid_request` otherwise), enforces the manifest's
types and size (`422 validation_failed`, `413 payload_too_large`), and returns
a URL learners can load. Storing the same id twice is a no-op.

The editor uploads an image only when GET says the host doesn't have it, then
puts the returned URL into the package. Hosts never fetch from the editor (its files are private to the author's workspace, so a host could not).

Schema: `schemas/asset.schema.json`.

## PUT /v1/courses/{course_id}

<a id="put-organization"></a>**Organization (2.0).** `course.organization` is `{ "host_org_id": "<id>" }`
when the course was written in an editor workspace for one of the host's
organizations (the id from the launch token's `orgs`), and `null` for a
personal workspace. Hosts link a **new** course to that organization (refusing an
actor who isn't a creator or admin there) or, for `null`, to their default.
Since 2.7 a course that already exists **stays in the organizations it is in**:
being in an organization decides who sees the course, and a host's default
organization usually holds every user. A host never adds a link on a publish
over an existing course; it refuses a package naming an organization the course
isn't in (`409 conflict` at `course.organization.host_org_id`), and reads `null`
as "keep it where it is" (a copy in a personal workspace, such as a platform
admin's copy of an organization's course). Adding a course to another
organization is done in the host's own admin.

**Department (2.2).** `course.department` is `{ "host_department_id": "<id>" }`
when the course belongs to one of the organization's departments (an id from the
launch token's `orgs[].departments`), and `null` for the whole organization.
Hosts should check the department belongs to the course's organization and that
the publisher may use it (an organization admin, or a member of it), refusing
with `403 forbidden` otherwise.

<a id="learner-choices"></a>**Learner choices (2.3).** `course.metadata` is
`{ "domains": [string], "future_goals": [string], "departments": [string], "require_future_goal": boolean }`.
A learner picks one domain (required) and, while `require_future_goal` is true, one future goal; a
department is always optional. A course with no domain can never be opened by a learner, so the
editor refuses to submit one without a domain (or, when goals are required, without a goal). Hosts
add the labels they lack, remove labels that are no longer listed, and keep (with a warning) any
label a learner has already chosen. `departments` here are the learner's own team choice, not the
organization departments of `course.department`.

<a id="personalized-blocks"></a>**Personalized blocks (2.5).** `workplace_scenario` has `personalized: true`
and `data: { component_prompt, metadata_fields, generated? }`. The author writes `component_prompt` (it may use
`{{domain}}`, `{{department}}` and `{{future_goal}}`) and picks `metadata_fields`. The host generates the text per
learner group after publishing and stores it as `data.generated`. An editor must not send `generated`; a host may
accept it only when it is identical to what the host already stores for that block id (an editor returning what it
was given), and otherwise refuses the package with `422`. Changing a lesson's content may discard the host's
generated copies for that lesson, so a host should treat an unchanged package as a no-op.

<a id="access-mode"></a>**Access mode (2.4).** `course.access_mode` is `"sponsored"` or `"individual"`.
It is decided in the editor by an organization admin of the course's organization or by platform
staff, and only for organization courses (a personal course never sends it). A host applies it to
the course's link with the package's organization (inara-next: `course_organizations.access_mode`).
Sponsored makes the course free to the organization's members, so since 2.7 a host should check who
sends it: apply it only for an admin of that organization or a platform admin, and leave it as it is
for anyone else (a creator's package carries the setting an admin chose, so don't refuse it). The
host's default organization (every user) is a platform admin's alone. It is not applied while a live
course's save waits for a reviewer: it takes effect with the reviewer's publish.
Absent means "leave the host's setting as it is".

<a id="placement-size"></a>**Placement size (2.4).** `course.placement_size` is the number of questions each
learner is asked per level, drawn at random from that level's bank (`levels[].placement`). `null`
means the platform's default (inara-next: 5, as 1 easy + 2 medium + 2 hard, or 10 medium/hard for
`professional` courses); absent means "leave the host's setting as it is". The editor requires each
level with lessons to have at least that many questions. A host with a smaller bank asks what it has.

**Publishing (2.2; `approved` in 2.0 and 2.1).** When a package says
`review.status = published`, hosts should make the course live for the
organization's members (subject to their own publish requirements), and while a
course is live, not apply content from packages that aren't `published`, so
unreviewed edits never reach learners. `approved` is *not* live: it means the
organization's admin approved and a platform admin has yet to publish; hosts
keep the course hidden from learners.

Makes the host's copy of the course match the package. `{course_id}` must equal
`course.id`.

The package (`schemas/course-package.schema.json`, example in
`fixtures/course-package.json`):

```jsonc
{
  "protocol": "1.0",
  "course": {
    "id": "7f72e600-…",            // editor UUID, stable forever
    "revision": 12,                // increases with every change in the editor
    "title": "…", "summary": "…", "learning_objectives": ["…"], "audience": "…",
    "cover_image_url": "https://…" | null,   // an asset URL from PUT /v1/assets
    "length_hours": 2, "lesson_size": "short" | "medium" | "long",
    "pricing": { "type": "free" } | { "type": "paid", "amount": 49, "currency": "USD" }
  },
  "review": {
    "status": "draft" | "in_review" | "changes_requested" | "approved" | "published" | "rejected" | "unpublished",
    "note": "…" | null,            // the reviewer's note for this status
    "changes": [{ "id": "…", "text": "…", "done": false }]
  },
  "levels": [                      // in display order
    { "key": "associate", "title": "Associate", "modules": [
      { "id": "…uuid", "title": "…", "summary": "…", "lessons": [
        { "id": "…uuid", "title": "…", "content": { /* lesson content */ } | null }
      ] }
    ], "placement": [              // 2.1; optional
      { "id": "…uuid", "question": "…", "options": ["…", "…"], "correct_index": 0,
        "difficulty": "easy" | "medium" | "hard", "explanation": "…" | null }
    ] }
  ],
  "actor": { "id": "user_local_creator", "name": "…", "email": "…" },
  "sent_at": "2026-10-05T09:00:00.000Z"
}
```

Semantics the host must implement:

- **Full replace of structure.** Levels, modules and lessons appear in display
  order. Anything the host has for this course that the package doesn't list
  is removed. A module or lesson whose id now sits under a different parent
  **moves** there; hosts should keep learner progress on moved content.
- **`content: null`** means the editor has nothing publishable for that lesson
  right now (never written, or it has errors). The host keeps whatever content
  it already has for it; a new lesson is created without content.
- **Content** is the lesson envelope `{version: 1, format: "blocks",
  sections: [{id, title?, required_to_advance, blocks: [{id, type,
  personalized, data}]}]}` (`schemas/lesson-content.schema.json`). Block `data`
  per type is specified in `json-guide/engine-reference.md`. The host validates
  it and reports problems with paths (below).
- **Review status** is the editor's workflow state. The host maps it to its own
  (e.g. "in_review" → its review queue). A host may keep states it owns
  (e.g. "live") and must say so in `warnings` when it can't apply a status.
- **Placement (2.1).** `levels[].placement` is the level's placement
  question bank: learners answer questions from it before starting the course
  so the host can start them at the right level. It replaces whatever bank the
  host has for that level (`[]`: none); a missing `placement` leaves the
  host's bank alone. Only complete questions are sent. The editor won't let a
  course become `approved` (or `published`) until every level with lessons has at
  least 1 easy, 1 medium and 1 hard question, so hosts may treat the bank of an
  `approved` or `published` package as reviewed. The exception is the top level
  (`advanced`): its bank is optional, so an `approved` or `published` package may
  carry `placement: []` for it, and a host should not warn about that (a learner
  who passes the level below is placed at the top level without a quiz of its own).
  A top-level bank that has questions is complete, like any other. How many questions a learner sees and the pass mark
  are the host's choice.
- **Course pricing, length and audience** are informational; hosts may ignore
  them.
- **Concurrency.** The host applies packages for one course one at a time. The
  editor sends them one at a time per course, in revision order.
- **Atomic.** Validate everything before writing; apply in one transaction.

Responses:

`200` (`schemas/publish-result.schema.json`):

```json
{
  "protocol": "1.0",
  "course_id": "7f72e600-…",
  "revision": 12,
  "host": { "id": "153", "admin_url": "https://host/admin/courses/153" },
  "changes": { "created": 3, "updated": 1, "deleted": 0, "moved": 1 },
  "warnings": ["“Intro” wasn't approved: it has no Arabic translation"]
}
```

Errors are below. Nothing is written when the host answers with an error.

## DELETE /v1/courses/{course_id}

Removes the course on behalf of `actor`, the person deleting it (`?actor=<host user id>`, the same id as
`actor.id` in a package; the query is part of the signed path). Since 2.7. A host answers `400 invalid_request`
without it, and `403 forbidden` when that person isn't allowed to remove this course (see [Who](#who)): a live
course only by a platform admin. `200 {"course_id", "archived"}`. Since 2.7 a host should **archive, not delete**:
the course leaves its catalogue and its lists, but its content, learners' progress and purchases stay (the
reference host marks it `RETIRED`), and it answers `archived: true`. The editor hides the course on its side the
same way; nothing is deleted anywhere. `archived: true` means the
host kept an archived copy (for example because of payment records).
`404 not_found` if the host doesn't have the course; the editor treats that as
success.

## Courses on the host

*Since 2.6. A host that offers it says `capabilities.adopt: true` in its manifest.*

An admin should be able to edit any course of their organization in the editor, whoever or whatever created it
on the host. The first time they open one, the editor **adopts** it: it takes a copy that keeps the host's ids (course,
module, lesson and placement-question ids), so publishing it later is the ordinary `PUT /v1/courses/{id}` and
updates that very course. Two signed requests, both read-only; `actor` (a host user id, the launch token's `sub`) is
in the query, which the signature covers:

**`GET /v1/courses/{course_id}?actor={user_id}`** answers `200` with a snapshot (`schemas/course-snapshot.schema.json`):
the course (`id`, `title`, `summary`, `cover_image_url`, `status` as in a package or `null` when the host
retired it, linked `organizations` with their `access_mode`, learner `metadata`, `placement_size`, timestamps, and
the `quiz_prompt` if it has one), the three `levels` with their `modules`, `lessons` and `placement` bank, `warnings`,
`workspace` (the organization, among those the actor administers, the copy belongs in, or `null` for their own
space) and a `version`. A lesson's `content` is its lesson content object, or `null` with a `problem`
(`text_only`: not blocks, `no_content`) when the editor can't open it. Errors: `403 forbidden` when the actor
may not use the editor or may not open this course, `404 not_found`.

**`GET /v1/courses?actor={user_id}`** answers `200 {"protocol", "courses": [{"id","title","status","organizations","updated_at"}]}`:
the courses that actor may open. `schemas/course-list.schema.json`.

*Who may open a course* is the host's decision: a platform-wide admin, or an admin of one of the organizations the
course is linked to. A creator writes their own courses in the editor and doesn't open others'.

**`version`** is a stamp of everything a publish can overwrite (title, summary, cover, status, structure, lessons'
content, placement, learner choices). It must be the same for the same content on every read, and different when
any of that changes; timestamps, organization links and anything a publish leaves alone must not move it. The
editor stores it and sends it back as `course.base_version` on its next publish. If the host's course no longer has
that version, the host answers **`409 conflict`** with an error at `["course","base_version"]` and writes nothing; the
editor then offers to refresh its copy from the host. A successful publish answers the new `version`. A package
without `base_version` is never checked.

**Opening from the host.** The launch token may carry `open_course`, a course id the person asked to open (for
instance from a button on the host's course page). A host puts it in only when that person may open the course; the
editor then brings the course across (if it hasn't got it) and opens it, instead of the usual landing page.

## Errors

Every error is an RFC 9457 problem (`Content-Type: application/problem+json`,
`schemas/problem.schema.json`):

```json
{
  "type": "https://inara.dev/course-publishing-protocol/problems/validation_failed",
  "title": "Some lessons can't be accepted",
  "status": 422,
  "code": "validation_failed",
  "detail": "…",
  "errors": [
    { "path": ["levels", 0, "modules", 1, "lessons", 0, "content", "sections", 2, "blocks", 0, "data", "options"],
      "message": "An MCQ needs at least two options" }
  ]
}
```

`path` points into the request body; the editor uses it to tell the author which
lesson, section and block to fix.

| Status | `code` | When |
|---|---|---|
| 400 | `invalid_request` | Malformed JSON, schema violation, id mismatch, hash mismatch |
| 401 | `unauthenticated` | Missing, stale or wrong signature |
| 403 | `forbidden` | Valid key, but not allowed: the actor may not publish (or decide), or the course isn't editor-managed |
| 404 | `not_found` | Unknown course or asset |
| 409 | `conflict` | Clashes with the host's rules (a title used elsewhere; a change that would destroy live data) |
| 413 | `payload_too_large` | Over `max_package_bytes` or the asset limit |
| 422 | `unsupported_protocol` | Unsupported protocol major |
| 422 | `validation_failed` | Content or structure the host can't accept; see `errors` |
| 5xx | `unavailable` | Try again later. The editor retries idempotent requests on 502/503/504 |

## Conformance

`npm run verify-host` runs the protocol checks against a live host (including, when it advertises `adopt`, the 2.6 course
endpoints and the `base_version` check):

```bash
PLATFORM_URL=http://localhost:3000/api/integrations/course-editor \
EDITOR_PRIVATE_KEYS=… PLATFORM_ACTOR_ID=<a host admin's user id> npm run verify-host
```

It creates a uniquely named test course, publishes and changes it, checks every
error code it can provoke, and deletes it again. Run it against a development
or staging host, never production. A host's CI can run it too.

## Implementing a host (checklist)

1. Route `/v1/*` under some base path, outside your user-session auth.
2. Verify the signature on the raw body before parsing it.
3. `GET /v1/manifest`.
4. `GET`/`PUT /v1/assets/{sha256}` to your file storage (or report `assets: null`).
5. `PUT /v1/courses/{id}`: parse, validate everything, then in one transaction
   upsert by editor id, move, remove, set statuses; return counts.
6. `DELETE /v1/courses/{id}?actor=` (2.7: require the actor).
7. Check the package's `actor` (creators publish, admins decide) and, for an existing course, their right to that course (2.7).
8. Launch: let creators and admins open the editor with a launch token that
   lists their organizations (`orgs`, `staff`), and give `host.launch_url` in
   the manifest.
9. Answer every error as a problem with a `code`.
10. Run `npm run verify-host` against it.

The inara-next implementation lives in inara-next under
`app/api/integrations/course-editor/v1/` and `lib/integrations/course-editor/`;
inara-v2's FastAPI implementation lives in inara-v2 under
`app/api/integrations/course_editor/` and `app/services/course_editor/`.
