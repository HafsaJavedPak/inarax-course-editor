# Course Editor — Roles & Permissions

Last updated: 2026-11-12

This is the single reference for **who is who**, **what each role can and cannot do**, and **who can see which course** in the course editor. It reflects the rules enforced in code, not an aspirational design.

The rules live in one place and every screen, page and API route asks them:

| Concern | Source of truth |
|---|---|
| The action vocabulary and every allow/deny | `lib/authz/policy.ts` (`can`, `canInTenant`, `reviewsAnything`) |
| Course sharing roles and guest limits | `lib/authz/sharing.ts` |
| Department (manager/member) rules | `lib/authz/departments.ts` |
| Which review stages a course goes through | `lib/review/pipeline.ts` |
| Review statuses and transitions | `lib/course-status.ts` |
| Per-request identity, workspaces, grants | `lib/authz/context.ts`, `lib/authz/identity.ts` |
| Tenant isolation (defence in depth) | `lib/db/tenant-db.ts`, `db/drizzle/*row_level_security*.sql` |
| Host sign-in roles | `lib/protocol/launch.ts`; host side: `inara-next/lib/integrations/course-editor/access.ts` |
| Tests that pin the behaviour | `tests/authz/policy.test.ts`, `sharing.test.ts`, `departments.test.ts`, `tests/review/*` |

---

## 1. The two layers you must keep separate

People often say "role" for two different things. The editor has **two independent layers**:

1. **Workspace membership** — your place in a workspace. This decides *which workspace* you work in and what you can do broadly there.
   - `owner` — the owner of a **personal** workspace.
   - `admin` — an organization admin, mirrored from the host at sign-in.
   - `creator` — an organization creator, mirrored from the host at sign-in.
2. **Course sharing grants** — a role on **one specific course**, given by sharing.
   - `co_owner`, `editor`, `commenter`, `viewer`.

On top of those there are two special positions that are **not** membership roles and **not** grants:

- **Author / owner of a course** — the person whose `owner_id` is on the course and who is still a member of its workspace.
- **Reviewer / publisher** — determined by being an org `admin` in the course's organization, or being **platform staff**. This is a capability, not a stored role.

And two cross-cutting modifiers:

- **Platform staff** (`users.staff`, from the host's `users.is_platform_admin`) — the "platform admin". Works in **every** workspace.
- **Department** roles (`member`, `manager`) — a scope *inside* an organization.

> **Key rule:** Access = membership **AND** role **AND** resource, **or** a course grant for that one course. There is no access without membership in the course's workspace, except (a) a grant on that exact course, or (b) platform staff, who are the explicit exception.

---

## 2. Role inventory

### 2.1 Host sign-in roles (who may open the editor at all)

The host platform (inara-next) decides who gets a launch token:

| Host role | Who | What it means in the editor |
|---|---|---|
| **admin** | An admin of any organization, **or a platform admin** | May open the editor; reviews courses. |
| **creator** | Someone an organization admin made a creator on the Members page (or invited as one) | May open the editor; writes courses and submits them for review. |
| **platform staff** (`staff: true`) | `users.is_platform_admin` on the host | Reviews courses in **personal** workspaces too, and **all** organizations. Needs no organization membership. |
| **learner** | Everyone else | **No access.** Does not see the Course editor tab and cannot sign in. |

Note: the host's default "inaraX" organization is the universal/default org; it is **never** sent as a workspace. So an individual creator ends up with exactly one workspace: their personal one.

### 2.2 Workspace membership roles

| Workspace | Role | Meaning |
|---|---|---|
| Personal (one per user, auto-created) | `owner` | The user owns this workspace and its courses. Personal workspaces are not shared as workspaces — only individual courses can be shared. |
| Organization (mirrored from the host) | `admin` | Everything on every course in that organization, including the organization review stage. |
| Organization | `creator` | Creates courses there; works on the courses they own. Other creators' courses are invisible. |
| Organization | *no membership* | Nothing. The workspace and its courses answer **404**, never 403. |

Every signed-in user gets a personal workspace, including platform staff. Platform staff do **not** therefore gain the right to create courses inside someone else's workspace — they create in their own personal workspace, or work on courses they can already reach.

### 2.3 Department roles (inside an organization only)

| Role | Can | Cannot |
|---|---|---|
| `member` | Belong to the department; **assign their own courses** to it; choose it when creating/editing their own course. | See or touch other people's department courses. |
| `manager` | **Read**, see **history**, **share**, and **take down** the courses of their department. | Edit, submit, approve, release, delete, change settings, transfer, sponsor, or use AI on them. A manager is an overseer, not an author or reviewer. |

An organization **admin** sees every department (and every course) in the organization. Departments are flat — no nesting — and a course belongs to **at most one** department, or to none (the whole organization).

### 2.4 Course sharing roles (one course only)

Roles, highest first:

| Role | One-line summary |
|---|---|
| `co_owner` | Everything the owner does **except deleting the course and managing co-owners**; may submit for review. |
| `editor` | Edits the content (outline and lessons, **not** course settings); sees and restores history; may use AI. |
| `commenter` | Reads and sees history (comments are a later phase). |
| `viewer` | Reads and previews only. |

A grant reaches **exactly one course** — never the rest of its workspace. A grant **never** makes anyone a reviewer, a releaser, or able to delete.

### 2.5 Two other course-level distinctions

- **Adopted course** — a course copied from the platform (opened in the editor). It has **no author**, so the admins of its organization and platform staff **stand in for the author**. Courses *written* in the editor keep the separation between writing and reviewing.
- **Sample course** — the owner's own copy for learning the editor. It is never submitted, reviewed, released or published, and never appears in the catalogue.

---

## 3. The action vocabulary

Every permission check is one of these actions (`CourseAction` in `lib/authz/policy.ts`):

| Action | What it gates |
|---|---|
| `course.read` | Open / see the course and its lessons. |
| `course.edit` | Edit the outline, lessons and content. |
| `course.settings` | Change the course's settings (title, summary, pricing, limits, department…). |
| `course.submit` | Submit for review, withdraw, tick off requested changes (the author's side). |
| `course.review` | The **organization** review stage: approve, reject, request changes; also the review area. |
| `course.release` | The **platform** stage: publish an approved course, or send it back. |
| `course.publish` | Save/push the saved content to the platform (Save / Ctrl+S), and retry a failed release. **Not** an approval. |
| `course.export` | Download/export the course. |
| `course.delete` | **Delete the course permanently**: hard-delete it and all its data from the editor, and ask the platform to remove/archive it too. See §3.1. |
| `course.history` | See revision history and compare versions. |
| `course.restore` | Restore an earlier version (written forward as a new revision). |
| `course.share` | Give, change and remove grants and invitations. |
| `course.takedown` | **Unpublish a live course**: move it from `published` to `unpublished` so it leaves the catalogue, keeping its content and history. See §3.1. |
| `course.transfer` | Hand an organization course to another owner. |
| `course.sponsor` | Decide whether the organization sponsors the course (members enroll without purchasing). |
| `course.ai` | Request an AI job (generate text/images). Output is only a suggestion. |
| `course.ai.apply` | Accept a ready AI job's candidate — the only action that turns AI output into content. |

Workspace-level actions:

| Action | What it gates |
|---|---|
| `tenant.view` | See a workspace and its course list. |
| `course.create` | Create a new course in a workspace. |

### 3.1 "Delete" vs. "takedown" — they are different actions

These are easy to confuse, so here is the exact difference. **Delete removes the course; takedown only unpublishes it.**

| | **Delete** (`course.delete`) | **Takedown** (`course.takedown`) |
|---|---|---|
| **What it means** | Permanently remove the course. | Take a **live** course out of the catalogue. |
| **Effect in the editor** | **A real, hard delete.** The `courses` row is deleted, and foreign-key cascades delete its lessons, revisions and history, grants and invitations, live collaboration documents, reviews, releases and AI jobs. There is no soft-delete column. Uploaded images are kept (they may be shared). Nothing can be restored from the editor. | The course stays. Its status becomes `unpublished`, all approvals are revoked, and its history gets a "Taken down from the catalogue" event (with the reviewer's note, if any). |
| **Effect on the platform** | The editor asks the platform to remove the course **before** deleting it locally. If that call fails, the course is **not** deleted locally, so it can't be left live with no way to manage it. How the host removes it is the host's choice: **inara-next archives it (status `RETIRED`) and never hard-deletes it**, so its content, learners' progress and purchases stay. A host with no delete support reports it as kept on the platform. | The editor publishes the `unpublished` status so the course leaves every catalogue it was in. Content, revisions and collaborators are kept, so it can be edited and submitted for review again later. |
| **When it is allowed** | Any status, with one exception: a course in `in_review` can't be deleted by its author ("Withdraw the course from review before deleting it"). A reviewer may delete during review. | Only from `published` ("Only a published course can be taken down"). It is a review-workflow decision, not a settings change. |
| **Who may do it** | The **author**, or a **reviewer** (an organization admin in that organization, or platform staff). **Not** a co-owner, editor, commenter or viewer. | The **author**, a **co-owner**, an **organization admin** in their organization, a **department manager** of its department, or **platform staff**. Never the sample course. |
| **Reversible?** | **Not in the editor** — the course, its history and its collaborators are gone. The platform may still hold an archived copy its own admin can reach. | **Yes.** Edit it and submit it for review again; it can be published again. |
| **Audit** | An audit-log entry `course.delete`. | A `taken_down` entry in the course's review history. |

In short: **takedown is a review-workflow action on a live course; delete is permanent removal of the course from the editor.** If you want the course to stop being visible to learners, that is takedown. If you want it gone from the editor, that is delete.

> **Direct answer — is delete a real delete?** **In the editor, yes:** the row is deleted and cascades remove the course's lessons, revisions, history, grants, invitations, reviews, releases and AI jobs. **On inara-next, no:** its DELETE endpoint archives the course (`RETIRED`) and keeps the row so learner progress and purchases survive. So the editor forgets the course; the host keeps an archived copy.

> **Host note (inara-next):** the host enforces its own actor check on top of the editor's. For a **live** course, inara-next treats takedown/removal as a **platform admin's** decision. If another role triggers a takedown, the editor records the status change locally but the release can be refused by the platform and remain a failed release until a platform admin completes it. See `inara-next/lib/integrations/course-editor/course-rights.ts`.

---

## 4. The master permission matrix

Legend: **✓** allowed · **—** not allowed · **own** only when the course is the person's (author) · **org** organization courses only · **sample** the special sample course is excluded.

### 4.1 Personal workspaces

| Actor | Read | Edit | Settings | Submit | Org review | Platform release | Save/push | Export | Delete | History | Restore | Share | Takedown | Transfer | Sponsor | AI | AI apply |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Owner**, own course | ✓ | ✓ | ✓ | ✓ | — | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — | ✓ | ✓ |
| **Platform staff**, someone else's personal course | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓ | ✓ | — | — | ✓ | ✓ |
| **Platform staff**, own personal course (also owner) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — | ✓ | ✓ |
| **Stranger** (no grant) | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| **Org admin of another org** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |

Important: platform staff **do not submit or restore** a personal course they did not write. On a personal course they own, they are also its author, so they can.

### 4.2 Organization courses (written in the editor)

| Actor | Read | Edit | Settings | Submit | Org review | Platform release | Save/push | Export | Delete | History | Restore | Share | Takedown | Transfer | Sponsor | AI | AI apply |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Creator**, own course (author) | ✓ | ✓ | ✓ | ✓ | — | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓ | ✓ |
| **Creator**, another creator's course | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| **Org admin**, any course in the org | ✓ | ✓ | ✓ | own | ✓ | — | ✓ | ✓ | ✓ | ✓ | own | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| **Org admin**, their own course | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| **Department manager**, their department's course | ✓ | — | — | — | — | — | — | — | — | ✓ | — | ✓ | ✓ | — | — | — | — |
| **Department member** on someone else's course | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| **Platform staff**, any org course | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| **Admin of another org** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |

Notes:

- An org admin **reviews** a creator's course but **does not submit or restore it**: writing and reviewing stay apart.
- An org admin **can review their own course** at the organization stage, but can **never release** it at the platform stage — that is platform staff only.
- A department manager **never approves**, even for their own department.

### 4.3 Organization courses adopted from the platform

An adopted course has no author, so the organization's admins and platform staff act as its author:

| Actor | Difference from an editor-written course |
|---|---|
| **Org admin** of its organization | Gains `submit` and `restore` (acts as author). Still cannot `release`. |
| **Platform staff** | Everything, including `submit` and `restore` **and** `release`. |
| **Creator** of the organization | Nothing — a creator cannot adopt or open another person's platform course. |
| **Admin of another organization** | Nothing. |
| **Stranger** | Nothing. |

### 4.4 Shared courses (grants)

| Grant | Read | Edit | Settings | Submit | Org review | Platform release | Save/push | Export | Delete | History | Restore | Share | Takedown | Transfer | Sponsor | AI | AI apply |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `co_owner` | ✓ | ✓ | ✓ | ✓ | — | — | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | — | — | ✓ | ✓ |
| `editor` | ✓ | ✓ | — | — | — | — | — | — | — | ✓ | ✓ | — | — | — | — | ✓ | ✓ |
| `commenter` | ✓ | — | — | — | — | — | — | — | — | ✓ | — | — | — | — | — | — | — |
| `viewer` | ✓ | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |

- A co-owner can `submit` and `share` and `takedown`, but **cannot delete** the course or manage co-owners.
- An editor cannot submit, share, change settings, publish/push, export or take down; they *can* restore history.
- No grant can `review`, `release`, `delete`, `transfer` or `sponsor`.

### 4.5 The sample course

| Actor | Read | Edit | Settings | Submit | Review | Release | Save/push | Export | Delete | History | Restore | Share | Takedown |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Its owner | ✓ | ✓ | ✓ | — | — | — | — | ✓ | ✓ | ✓ | ✓ | ✓ | — |

The sample course is a pure sandbox. It is never submitted, reviewed, released, published or taken down, and never appears in a catalogue.

### 4.6 Platform staff at a glance

"Platform admin can see all" is true:

- Reads and manages courses in **every** workspace — personal and organization.
- Is a reviewer at the **organization** stage in any organization.
- Alone decides the **platform** stage (`release`) and **publishes**.
- Can edit as a reviewer, change settings, export, delete, see history, share, take down, sponsor, transfer and use AI.
- Does **not** automatically get `submit`/`restore` on a course someone else wrote (only on their own or an adopted course).
- Does **not** gain membership of other workspaces: no `course.create` there. They create in their own personal workspace.
- Row-level security and the query filter both let staff read every tenant (`0011_platform_staff_scope.sql`), which is the only tenancy exception in the system.

---

## 5. Who can see what

| Scope | Visible to |
|---|---|
| Their own personal workspace and its courses | The owner. |
| An organization's workspace and courses | Members of that organization (`admin`, `creator`). |
| Every course in an organization | That organization's `admin`. |
| Only the courses they own in an organization | `creator` (other creators' courses are invisible). |
| A department's courses | Department `manager` (read/history/share/takedown). Department `member` sees only what they own or are granted. |
| One shared course | Anyone with an **effective** grant on that course, even from outside its workspace. |
| Every workspace and course | Platform staff. |
| The review area (`/admin`) | Platform staff and any organization `admin`. Everyone else is redirected to `/dashboard`. |
| "Shared with me" | Courses granted from workspaces the user is not a member of. |
| A course in a workspace the user is not in, without a grant | **404**, not 403, so the course's existence is not disclosed. |

Enforcement is double:

1. `tenantFilter()` adds the workspace/grant filter to every query, and
2. Postgres row-level security re-checks the same scope on every row (`app.tenant_ids`, `app.staff`, `app.course_ids`), even if the application filter is forgotten.

---

## 6. Review stages and the catalogue

Publishing is a staged review. Which stages a course goes through depends on its workspace (`lib/review/pipeline.ts`):

| Workspace | Stages | Who approves | Result of approval |
|---|---|---|---|
| **Personal** | platform only | Platform staff | **Published** — live in the public catalogue. |
| **Organization, trusted** (`review_trusted`) | organization only | An admin of that organization (or platform staff) | **Published** — live for the organization's members. |
| **Organization, not trusted** | organization, then platform | Org admin, then platform staff | Org approval = **Approved, awaiting the platform** (not live); platform release = **Published**. |

Statuses (`lib/course-status.ts`):

| Status | Meaning |
|---|---|
| `draft` | Not submitted. Editable. |
| `in_review` | Waiting for review. Read-only for the author until withdrawn. |
| `changes_requested` | Reviewers want changes; tick each one off, then resubmit. |
| `approved` | Passed the organization, **waiting for the platform**. Not visible to learners. |
| `published` | Live in the catalogue. |
| `rejected` | Not accepted; edit, say what changed, resubmit (limited resubmissions). |
| `unpublished` | Taken down from the catalogue; edit and resubmit. |

Rules that follow from the statuses:

- **Who decides what:** the organization stage needs `course.review` (org admin of that organization, or platform staff); the platform stage needs `course.release` (platform staff only).
- **An org admin may pull back** an `approved` course before the platform publishes it — that is still an organization-stage decision.
- **Editing invalidates approvals:** editing an `approved` or `published` course moves it back to `draft`; it needs review again.
  - Reviewer edits made from the review area during review do **not** change the status.
- **Withdraw** works only from `in_review` and returns the course to `draft`.
- **Takedown** moves a live course to `unpublished` (it does **not** delete the course — see §3.1). The content and history are kept, so it can be edited and resubmitted.
- **Resubmission limit:** after a rejection, a course may be resubmitted up to 5 times; a reviewer can allow more.
- **Live-course safety on the host:** a creator's Save over a live course is recorded but **does not change what learners see** until a reviewer publishes it. Only a reviewer's publish changes live content/title/price/audience.
- **Platform behind:** a course is only shown as published once the platform actually has that decision; if the last publish failed or has not run, the lifecycle shows a "not on the platform yet" state and offers a retry.

### The user's example, precisely

> A creator writes a course in their **personal workspace**. They submit it. Only a **platform admin** reviews it there. When the platform admin accepts, the course becomes `published` and is live in the **public catalogue** on the host. That creator cannot approve their own course, and no organization admin has any say in a personal workspace.

For an **organization** course the path differs: its own **org admin** reviews first; if the organization is trusted, that approval publishes it; if not, it waits as `approved` for a **platform admin** to release it.

---

## 7. Sharing and collaboration in detail

### 7.1 Grant kinds

- **Member grant** — given to someone already in the course's workspace. It counts only while they remain a member. If they leave, it goes dormant (kept, not deleted) and comes back if they rejoin.
- **Guest grant** — given to someone **outside** the workspace. It counts only while the workspace allows guests, and it is **capped** at the workspace's `guest_max_role`. Turning guests off makes it dormant; turning them on restores it (at the cap).

### 7.2 Guest defaults per workspace kind

| Workspace | Guests allowed by default? | Highest guest role by default |
|---|---|---|
| Personal | **Yes** | `co_owner` |
| Organization | **No** | `commenter` (used only if guests are enabled) |

### 7.3 Who may give/change/remove what

| Granter | Highest role they may give |
|---|---|
| Course **owner** (author) | `co_owner` |
| Organization **admin** (or department **manager**, who shares like an admin) | `co_owner` |
| Course **co_owner** | `editor` (cannot create or touch other co-owners) |
| Course `editor` / `commenter` / `viewer` | none |
| Platform staff | `co_owner` |

Cascade rules: you can only manage a grant whose role is at or below your own maximum. You cannot change your own access. The owner cannot be removed as a collaborator. Limits: at most **100 collaborators** and **50 pending invitations** per course; invitation links expire after **7 days**.

### 7.4 What collaboration does *not* grant

- A grant never opens the rest of its workspace — only that one course.
- A grant never makes anyone a reviewer, releaser, approver, or able to delete.
- A grant does not let an editor change course settings, publish, submit, export or share.
- A viewer sees no history; a commenter sees history but cannot edit.

---

## 8. Departments (organization scope)

- A department is a **scope inside an organization**, never a separate tenant/workspace.
- An organization admin assigns a course to a department, or leaves it at "whole organization".
- A creator may assign their own course only to a department they belong to.
- A department manager can **read, see history, share and take down** the department's courses so they can manage who works on them — but **cannot edit, submit, approve, release, delete, transfer or sponsor**.
- Managers see only their own departments' courses; org admins see all.
- If the host removes a department, its courses fall back to the whole organization.

---

## 9. Courses that live on the platform (adoption)

- **Who may open one:** the **platform** decides — a platform admin (any course), or an **admin of an organization the course is linked to**. Creators do not open other people's platform courses.
- **Where the copy goes:** the workspace of the organization the person administers, or the platform admin's personal workspace.
- **Who owns it:** the admin who first opens it. But every admin of its organization and every platform admin can edit, submit, restore, use AI, publish and review it **whoever owns it** — because an adopted course has no author and its admins stand in for one.
- **Transfer:** the owner, an organization admin, or platform staff can hand it to another owner (any admin or creator of the organization). It is recorded in the course's history.
- **Refused courses:** lessons written by the generation pipeline (plain text rather than interactive blocks), retired courses, and courses whose title/summary exceed the editor's limits.
- **Platform changes underneath:** each copy carries the platform's version stamp. If the platform changed first, Save refuses and offers **Refresh from the platform**; refreshing adds a revision so local work is not lost.

---

## 10. Sign-in, sessions and role changes

- With a platform connected the editor has **no accounts of its own**. The host shows its Course editor link only to people it lets in (organization admins/creators and platform admins).
- Clicking it makes the host sign a short-lived, single-use launch token listing the user's organizations, their role in each, the trust flag, their departments, and whether they are platform staff.
- On sign-in the editor **mirrors** those organizations as workspaces. An organization missing from the token is one the user left, and its workspace goes.
- When the host changes someone's role or organizations it sends `user.access_changed`; the editor **ends all that person's sessions**, so their next click signs them in again with the new access.
- Sessions end on sign-out, after 8 hours, after 30 idle minutes, or when the host's signing key is rotated.
- Signing out of the editor also signs the browser out of the platform, so "Open the platform" does not sign them straight back in.
- Without a platform (`PLATFORM_ADAPTER=none`, local work) there is one local user who owns a personal workspace and also reviews it, so `/admin` works.

---

## 11. Explicit "cannot" list

These are the mistakes people most often assume are allowed:

- A **creator cannot** see, edit or review another creator's course in the same organization.
- A **creator cannot** approve or publish their own course. Only a reviewer approves/publishes.
- An **org admin cannot** submit or restore a creator's course (they only review it). On an **adopted** course they can, because they act as its author.
- An **org admin cannot** release at the platform stage. That is platform staff only.
- A **department manager cannot** edit, submit, approve or delete department courses.
- A **department member** gets nothing special on someone else's course.
- A **co-owner cannot** delete the course or manage co-owners.
- An **editor cannot** submit, share, change settings, publish, export or take down.
- A **commenter** cannot edit; a **viewer** cannot see history.
- **No grant** can review, release, delete, transfer or sponsor.
- A **stranger** gets **404**, not 403, on a course in a workspace they are not in.
- **Platform staff cannot** submit or restore a course someone else wrote, and cannot create courses in other people's workspaces.
- The **sample course** can never be submitted, reviewed, released, published or taken down.

---

## 12. One-hour recap

1. **Personal workspace:** the owner writes and submits; **platform admin** reviews and publishes → **public catalogue**.
2. **Organization:** `creator` writes and submits their own; `admin` reviews the whole organization; `manager` oversees one department without editing or approving.
3. **Platform:** an org admin can publish only if the organization is **trusted**; otherwise their approval means `approved` and a **platform admin** releases it.
4. **Sharing** adds `co_owner` / `editor` / `commenter` / `viewer` on **one course**, never reviewer rights and never delete.
5. **Platform staff** are the one exception that can read and manage every workspace — but they still do not write for someone else.
