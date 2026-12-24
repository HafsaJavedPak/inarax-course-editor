"use client"

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useHotkeys } from "react-hotkeys-hook"

// --- UI Primitives ---
import { Button } from "@/components/tiptap-ui-primitive/button"
import { Input } from "@/components/tiptap-ui-primitive/input"

// --- Icons ---
import { ArrowLeftIcon } from "@/components/tiptap-icons/arrow-left-icon"
import { ChevronDownIcon } from "@/components/tiptap-icons/chevron-down-icon"
import { ChevronUpIcon } from "@/components/tiptap-icons/chevron-up-icon"
import { TrashIcon } from "@/components/tiptap-icons/trash-icon"

// --- Course ---
import { LevelTabs } from "@/components/course/level-tabs"
import { RemovalPanel, type RemovalView } from "@/components/course/removal-panel"
import { StatusPanel, type Workflow } from "@/components/course/status-panel"
import { courseReducer, type CourseAction } from "@/components/course/course-state"
import { PlacementEditor } from "@/components/course/placement-editor"
import { SaveBar, type SaveStatus } from "@/components/lesson-editor/save-bar"
import { usePublish } from "@/components/lesson-editor/use-publish"
import {
  allModuleTitles,
  CourseSchema,
  getCourseLimits,
  LEVELS,
  uniqueTitle,
  type Course,
  type CourseModule,
  type LevelId,
  type ReviewStage,
} from "@/lib/course"
import { getSubmitBlockers, isLocked } from "@/lib/course-status"
import { coursePaths, modeHeaders } from "@/lib/admin-mode"
import { validateCourse, type CourseReport, type LessonStats } from "@/lib/course-validate"
import { imageSrc } from "@/lib/uploads"
import { placementIssues, placementLevels } from "@/lib/placement"

import { ShareDialog } from "@/components/course/share-dialog"
import type { CoursePermissions } from "@/lib/authz/context"
import { ROLE_LABELS } from "@/lib/authz/sharing"

import "@/components/lesson-editor/lesson-editor.scss"
import "@/components/course/course-builder.scss"

/** For callers that don't pass permissions (the review area): everything, as before sharing existed. */
const ALL_PERMISSIONS: CoursePermissions = {
  edit: true,
  settings: true,
  submit: true,
  publish: true,
  share: false,
  history: true,
  restore: true,
  takedown: true,
  delete: false,
  requestRemoval: false,
  decideRemoval: false,
  sponsor: false,
  transfer: false,
  ai: true,
  role: null,
  sample: false,
}

const AUTOSAVE_DELAY_MS = 800

export function CourseBuilder({
  initialCourse,
  initialReport,
  isAdmin = false,
  publishingEnabled = true,
  permissions,
  pipeline,
  removal,
}: {
  initialCourse: Course
  initialReport: CourseReport
  /** Admins can edit courses in review; their edits don't change the status. */
  isAdmin?: boolean
  /** False when no platform is set up: Save only saves locally. */
  publishingEnabled?: boolean
  /** What this person may do (lib/authz/context.ts permissionsFor); everything when omitted. */
  permissions?: CoursePermissions
  /** The review stages this course goes through, for the lifecycle track (lib/review/pipeline.ts); the platform's alone when omitted. */
  pipeline?: readonly ReviewStage[]
  /** The course's latest removal request, for the author's page; omitted where removal is handled elsewhere (the review area). */
  removal?: RemovalView | null
}) {
  const may = permissions ?? ALL_PERMISSIONS
  const [sharing, setSharing] = useState(false)
  const [course, rawDispatch] = useReducer(courseReducer, initialCourse)
  const [serverReport, setServerReport] = useState(initialReport)
  const [status, setStatus] = useState<SaveStatus>("saved")
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [selectedLevel, setSelectedLevel] = useState<LevelId>("associate")
  // Each level has its modules and its placement quiz; this picks which one shows.
  const [view, setView] = useState<"modules" | "placement">("modules")
  // Review state is owned by the server; it changes through the status panel,
  // or when a save of an accepted course moves it back to draft.
  const [workflow, setWorkflow] = useState<Workflow>({
    status: initialCourse.status,
    review_history: initialCourse.review_history,
    change_requests: initialCourse.change_requests,
    content_updated_at: initialCourse.content_updated_at,
  })
  const publisher = usePublish(initialCourse.id, isAdmin, initialCourse.published_at, publishingEnabled && may.publish)
  const { markChanged, publish } = publisher
  const readOnly = (isLocked(workflow.status) && !isAdmin) || !may.edit
  const paths = coursePaths(isAdmin)

  const revision = useRef(initialCourse.revision)
  const courseRef = useRef(course)
  const dirtyRef = useRef(false)
  const savingRef = useRef(false)
  const savePromiseRef = useRef<Promise<void> | null>(null)
  const router = useRouter()

  // Lesson stats only change when a lesson is saved, so keep the server's copy
  // and recompute the level budgets locally on every structural edit.
  const lessonStats = serverReport.lessonStats
  const report = useMemo(() => validateCourse(course, lessonStats), [course, lessonStats])
  const blockers = useMemo(() => getSubmitBlockers({ ...course, ...workflow }, report), [course, workflow, report])

  const dispatch = useCallback((action: CourseAction) => {
    // Apply to the ref right away so an immediate save (e.g. "Add & write")
    // sends this change, not the previous render's course.
    courseRef.current = courseReducer(courseRef.current, action)
    dirtyRef.current = true
    setStatus("dirty")
    markChanged()
    rawDispatch(action)
  }, [markChanged])

  /** Saves the latest course; if edits land mid-save, saves again afterwards. */
  const save = useCallback((): Promise<void> => {
    if (savingRef.current) return savePromiseRef.current ?? Promise.resolve()
    if (!dirtyRef.current) return Promise.resolve()

    // Don't send what the server will reject (e.g. a title being retyped).
    const parsed = CourseSchema.safeParse(courseRef.current)
    if (!parsed.success) {
      setStatus({
        error: parsed.error.issues[0]?.message ?? "Fix the highlighted fields",
      })
      return Promise.resolve()
    }

    savingRef.current = true
    dirtyRef.current = false
    setStatus("saving")

    savePromiseRef.current = (async () => {
      try {
        const res = await fetch(`/api/courses/${course.id}`, {
          method: "PUT",
          headers: modeHeaders(isAdmin, { "Content-Type": "application/json" }),
          body: JSON.stringify({ ...parsed.data, revision: revision.current }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          dirtyRef.current = true
          setStatus({ error: data.error ?? `Save failed (${res.status})` })
          return
        }
        revision.current = data.course.revision
        setServerReport(data.report)
        setWorkflow({
          status: data.course.status,
          review_history: data.course.review_history,
          change_requests: data.course.change_requests,
          content_updated_at: data.course.content_updated_at,
        })
        setSavedAt(new Date())
        setStatus(dirtyRef.current ? "dirty" : "saved")
      } catch {
        dirtyRef.current = true
        setStatus({ error: "Save failed: network error" })
      } finally {
        savingRef.current = false
        if (dirtyRef.current) setTimeout(() => void save(), AUTOSAVE_DELAY_MS)
      }
    })()
    return savePromiseRef.current
  }, [course.id, isAdmin])

  /** Saves now and waits for it; false if something stopped the save. */
  const flush = useCallback(async () => {
    await savePromiseRef.current
    await save()
    return !dirtyRef.current
  }, [save])

  /** The Save button: save locally now, then publish to the database. */
  const saveAndPublish = useCallback(async () => {
    if (!(await flush())) return // save failed; the status bar says why
    await publish()
  }, [flush, publish])

  useHotkeys("mod+s", () => void saveAndPublish(), {
    preventDefault: true,
    enableOnContentEditable: true,
    enableOnFormTags: true,
  })

  /**
   * Opens a lesson in the editor. The lesson page only opens lessons that are
   * saved in course.json, so pending course changes are saved first.
   */
  const openLesson = useCallback(
    async (lessonId: string) => {
      if (!(await flush())) return // save failed; the status bar says why
      router.push(coursePaths(isAdmin).lesson(course.id, lessonId))
    },
    [course.id, flush, isAdmin, router],
  )

  // Debounced autosave after each edit.
  useEffect(() => {
    if (!dirtyRef.current) return
    const timer = setTimeout(() => void save(), AUTOSAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [course, save])

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    if (status === "saved") return
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [status])

  const level = course.levels.find((l) => l.id === selectedLevel)!
  const levelLabel = LEVELS.find((l) => l.id === selectedLevel)!.label
  const levelIssues = report.issues.filter((i) => !i.target?.levelId || i.target.levelId === selectedLevel)
  const limits = getCourseLimits(course)
  const placementOpen = placementIssues(course).filter((i) => i.levelId === selectedLevel && !i.questionId).length > 0
  const placementRequired = placementLevels(course).includes(selectedLevel)

  const addModule = () =>
    dispatch({
      type: "addModule",
      levelId: selectedLevel,
      module: {
        id: crypto.randomUUID(),
        title: uniqueTitle("Module", allModuleTitles(course)),
        summary: "",
        lessons: [],
      },
    })

  const removeModule = async (mod: CourseModule) => {
    const lessonCount = mod.lessons.length
    const message = lessonCount
      ? `Delete “${mod.title}” and its ${lessonCount} lesson${lessonCount === 1 ? "" : "s"}? Lesson content is deleted too.`
      : `Delete “${mod.title}”?`
    if (!window.confirm(message)) return
    await Promise.all(mod.lessons.map((lesson) => deleteLessonFile(course.id, lesson.id, isAdmin)))
    dispatch({
      type: "removeModule",
      levelId: selectedLevel,
      moduleId: mod.id,
    })
  }

  return (
    <div className="le-app">
      <header className="le-topbar">
        <Link href={isAdmin ? `/admin/courses/${course.id}` : "/dashboard"} className="le-back">
          <ArrowLeftIcon className="tiptap-button-icon" />
          {isAdmin ? "Review page" : "Dashboard"}
        </Link>
        <span className="le-lesson-title">{course.title}</span>
        <div className="le-topbar-spacer" />
        <span className="le-muted course-summary-line">
          {course.length_hours} h · {limits.words.min}–{limits.words.max} words per lesson · {report.totalMinutes} min
          planned
        </span>
        <button
          type="button"
          className="in-btn in-btn-secondary in-btn-sm"
          title="See the course as learners will (saves first)"
          onClick={async () => {
            if (await flush()) router.push(paths.preview(course.id))
          }}
        >
          Preview
        </button>
        {may.history && (
          <button
            type="button"
            className="in-btn in-btn-secondary in-btn-sm"
            title="Every version of this course: compare and restore (saves first)"
            onClick={async () => {
              if (await flush()) router.push(paths.history(course.id))
            }}
          >
            History
          </button>
        )}
        {!isAdmin && (
          <button
            type="button"
            className="in-btn in-btn-secondary in-btn-sm"
            title={may.share ? "Share this course with people" : "Who has access to this course"}
            onClick={() => setSharing(true)}
          >
            {may.share ? "Share" : "People"}
          </button>
        )}
        <button
          type="button"
          className="in-btn in-btn-secondary in-btn-sm"
          onClick={async () => {
            if (await flush()) router.push(paths.settings(course.id))
          }}
        >
          Settings
        </button>
        <button
          type="button"
          className="in-btn in-btn-secondary in-btn-sm"
          title="Download this course, its lessons and images as a zip"
          onClick={async () => {
            // Save first so the zip matches what's on screen.
            if (!(await flush())) return
            // A file download, not a page: click a temporary download link.
            const link = document.createElement("a")
            link.href = `/api/courses/${course.id}/export`
            link.download = ""
            link.click()
          }}
        >
          Download
        </button>
        <SaveBar status={status} savedAt={savedAt} publisher={publisher} onSave={() => void saveAndPublish()} />
      </header>

      <main className="course-builder">
        {course.cover_image_url && (
          // eslint-disable-next-line @next/next/no-img-element -- arbitrary author-supplied URLs
          <img className="course-cover" src={imageSrc(course.cover_image_url)} alt="" />
        )}

        {may.sample ? (
          <section className="sp sp-sample" aria-labelledby="sp-sample-title">
            <h2 id="sp-sample-title">Your sample course</h2>
            <p>
              A tour of the editor: each lesson uses a few kinds of block and explains when to use them. This copy is yours,
              so open the lessons, change anything and use <strong>Preview</strong> to see it as learners will.
            </p>
            <p>
              It can&apos;t be submitted for review or published. When you&apos;re ready, start your own course from{" "}
              <Link href="/dashboard">Your courses</Link>.
            </p>
          </section>
        ) : (
          <StatusPanel
            course={course}
            workflow={workflow}
            blockers={blockers}
            onWorkflowChange={setWorkflow}
            beforeSubmit={flush}
            isAdmin={isAdmin}
            canSubmit={may.submit}
            mayTakeDown={may.takedown}
            pipeline={pipeline}
            publishedAt={publisher.publishedAt?.toISOString() ?? null}
            platformEnabled={publisher.enabled}
          />
        )}
        {removal !== undefined && !may.sample && (
          <RemovalPanel
            courseId={course.id}
            title={course.title}
            status={workflow.status}
            initial={removal}
            mayRequest={may.requestRemoval}
            mayDecide={may.decideRemoval}
            mayRemove={may.delete}
            mayEdit={may.edit}
          />
        )}
        {sharing && <ShareDialog courseId={course.id} onClose={() => setSharing(false)} />}
        {may.role && !isAdmin && (
          <p className="le-banner" data-tone="admin" role="status">
            Shared with you as {ROLE_LABELS[may.role].toLowerCase()}.
            {!may.edit && " You can read this course but not change it."}
          </p>
        )}

        <LevelTabs budgets={report.levels} selected={selectedLevel} onSelect={setSelectedLevel} />

        <div className="course-view-tabs" role="tablist" aria-label={`${levelLabel} content`}>
          <button type="button" role="tab" aria-selected={view === "modules"} onClick={() => setView("modules")}>
            Modules
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "placement"}
            data-attention={placementRequired && placementOpen}
            onClick={() => setView("placement")}
          >
            Placement quiz ({level.placement?.length ?? 0})
          </button>
        </div>

        {/* In review: every control below is disabled; lessons open read-only. */}
        <fieldset className="course-fieldset" disabled={readOnly}>
          {view === "placement" ? (
            <PlacementEditor
              levelId={selectedLevel}
              questions={level.placement ?? []}
              required={placementRequired}
              size={course.placement_size ?? null}
              dispatch={dispatch}
            />
          ) : (
            <section className="course-level" aria-label={`${levelLabel} modules`}>
              {level.modules.length === 0 && (
                <p className="le-empty">No modules in {levelLabel} yet. Add a module, then add lessons to it.</p>
              )}

              {level.modules.map((mod, moduleIndex) => (
                <ModuleCard
                  key={mod.id}
                  courseId={course.id}
                  module={mod}
                  index={moduleIndex}
                  count={level.modules.length}
                  lessonStats={lessonStats}
                  lessonMinutes={limits.minutes_per_lesson}
                  dispatch={(action) =>
                    dispatch({
                      ...action,
                      levelId: selectedLevel,
                    } as CourseAction)
                  }
                  onRemove={() => void removeModule(mod)}
                  onOpenLesson={(lessonId) => void openLesson(lessonId)}
                  readOnly={readOnly}
                  isAdmin={isAdmin}
                />
              ))}

              <Button variant="ghost" className="le-list-add" showTooltip={false} onClick={addModule}>
                <span className="tiptap-button-text">+ Add module to {levelLabel}</span>
              </Button>
            </section>
          )}
        </fieldset>

        {levelIssues.length > 0 && (
          <section className="course-issues" aria-label="Course checks">
            <h2>Checks</h2>
            <ul>
              {levelIssues.map((issue, i) => (
                <li key={i} data-level={issue.level}>
                  {issue.message}
                  {issue.target?.placement && view !== "placement" && (
                    <>
                      {" "}
                      <button type="button" className="course-issue-link" onClick={() => setView("placement")}>
                        Go to placement quiz
                      </button>
                    </>
                  )}
                  {issue.target?.lessonId && (
                    <>
                      {" "}
                      <Link href={paths.lesson(course.id, issue.target.lessonId)} className="course-issue-link">
                        Go to lesson
                      </Link>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  )
}

async function deleteLessonFile(courseId: string, lessonId: string, isAdmin: boolean) {
  // 404 just means the lesson was never saved; nothing to clean up.
  await fetch(`/api/courses/${courseId}/lessons/${lessonId}`, {
    method: "DELETE",
    headers: modeHeaders(isAdmin),
  }).catch(() => {})
}

/** A CourseAction without `levelId`; the builder adds the selected level. */
type WithoutLevel<A> = A extends unknown ? Omit<A, "levelId"> : never
type ModuleAction = WithoutLevel<CourseAction>

function ModuleCard({
  courseId,
  module: mod,
  index,
  count,
  lessonStats,
  lessonMinutes,
  dispatch,
  onRemove,
  onOpenLesson,
  readOnly,
  isAdmin,
}: {
  courseId: string
  module: CourseModule
  index: number
  count: number
  lessonStats: Record<string, LessonStats | undefined>
  lessonMinutes: number
  dispatch: (action: ModuleAction) => void
  onRemove: () => void
  onOpenLesson: (lessonId: string) => void
  readOnly: boolean
  isAdmin: boolean
}) {
  const [newLessonTitle, setNewLessonTitle] = useState("")

  /** Adds a lesson; with `write`, opens it in the lesson editor straight away. */
  const addLesson = (write: boolean) => {
    const id = crypto.randomUUID()
    const title = newLessonTitle.trim() || uniqueTitle("Lesson", mod.lessons.map((l) => l.title))
    dispatch({ type: "addLesson", moduleId: mod.id, lesson: { id, title } })
    setNewLessonTitle("")
    if (write) onOpenLesson(id)
  }

  const removeLesson = async (lessonId: string, title: string) => {
    if (!window.confirm(`Delete lesson “${title}” and its content?`)) return
    await deleteLessonFile(courseId, lessonId, isAdmin)
    dispatch({ type: "removeLesson", moduleId: mod.id, lessonId })
  }

  const moduleMinutes = mod.lessons.reduce((sum, lesson) => sum + (lessonStats[lesson.id]?.minutes || lessonMinutes), 0)

  return (
    <article className="le-block course-module">
      <header className="le-block-header course-module-header">
        <span className="course-module-index">{index + 1}</span>
        <input
          className="course-module-title"
          dir="auto"
          value={mod.title}
          placeholder="Module title"
          aria-label="Module title"
          aria-invalid={!mod.title.trim()}
          onChange={(e) =>
            dispatch({
              type: "updateModule",
              moduleId: mod.id,
              patch: { title: e.target.value },
            })
          }
        />
        <span className="le-muted">
          {mod.lessons.length} lesson{mod.lessons.length === 1 ? "" : "s"} · ~{moduleMinutes} min
        </span>
        <div className="le-block-actions">
          <Button
            variant="ghost"
            size="small"
            tooltip="Move module up"
            aria-label="Move module up"
            disabled={index === 0}
            onClick={() => dispatch({ type: "moveModule", moduleId: mod.id, offset: -1 })}
          >
            <ChevronUpIcon className="tiptap-button-icon" />
          </Button>
          <Button
            variant="ghost"
            size="small"
            tooltip="Move module down"
            aria-label="Move module down"
            disabled={index === count - 1}
            onClick={() => dispatch({ type: "moveModule", moduleId: mod.id, offset: 1 })}
          >
            <ChevronDownIcon className="tiptap-button-icon" />
          </Button>
          <Button variant="ghost" size="small" tooltip="Delete module" aria-label="Delete module" onClick={onRemove}>
            <TrashIcon className="tiptap-button-icon" />
          </Button>
        </div>
      </header>

      <div className="le-block-body le-stack">
        <Input
          value={mod.summary}
          placeholder="What this module covers (optional)"
          aria-label="Module summary"
          onChange={(e) =>
            dispatch({
              type: "updateModule",
              moduleId: mod.id,
              patch: { summary: e.target.value },
            })
          }
        />

        <ol className="course-lessons">
          {mod.lessons.map((lesson, lessonIndex) => {
            const stats = lessonStats[lesson.id]
            return (
              <li key={lesson.id} className="course-lesson">
                <span className="le-list-index">{lessonIndex + 1}</span>
                <Input
                  value={lesson.title}
                  placeholder="Lesson title"
                  aria-label={`Lesson ${lessonIndex + 1} title`}
                  aria-invalid={!lesson.title.trim()}
                  onChange={(e) =>
                    dispatch({
                      type: "renameLesson",
                      moduleId: mod.id,
                      lessonId: lesson.id,
                      title: e.target.value,
                    })
                  }
                />
                <span className="course-lesson-stats" data-has-content={!!stats} data-errors={(stats?.errors ?? 0) > 0}>
                  {stats
                    ? `${stats.words} words · ${stats.sections} section${stats.sections === 1 ? "" : "s"} · ${stats.minutes < 1 ? "<1" : `~${stats.minutes}`} min${stats.errors ? ` · ${stats.errors} issue${stats.errors === 1 ? "" : "s"}` : ""}`
                    : "Not started"}
                </span>
                <Link
                  className="course-lesson-open"
                  href={coursePaths(isAdmin).lesson(courseId, lesson.id)}
                  onClick={(e) => {
                    // Save pending course changes first so the lesson page can find it.
                    e.preventDefault()
                    onOpenLesson(lesson.id)
                  }}
                >
                  {readOnly ? "View" : stats ? "Edit" : "Write"}
                </Link>
                <div className="le-item-controls">
                  <Button
                    variant="ghost"
                    size="small"
                    tooltip="Move lesson up"
                    aria-label="Move lesson up"
                    disabled={lessonIndex === 0}
                    onClick={() =>
                      dispatch({
                        type: "moveLesson",
                        moduleId: mod.id,
                        lessonId: lesson.id,
                        offset: -1,
                      })
                    }
                  >
                    <ChevronUpIcon className="tiptap-button-icon" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="small"
                    tooltip="Move lesson down"
                    aria-label="Move lesson down"
                    disabled={lessonIndex === mod.lessons.length - 1}
                    onClick={() =>
                      dispatch({
                        type: "moveLesson",
                        moduleId: mod.id,
                        lessonId: lesson.id,
                        offset: 1,
                      })
                    }
                  >
                    <ChevronDownIcon className="tiptap-button-icon" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="small"
                    tooltip="Delete lesson"
                    aria-label="Delete lesson"
                    onClick={() => void removeLesson(lesson.id, lesson.title)}
                  >
                    <TrashIcon className="tiptap-button-icon" />
                  </Button>
                </div>
              </li>
            )
          })}
        </ol>

        <form
          className="le-inline course-add-lesson"
          onSubmit={(e) => {
            e.preventDefault()
            addLesson(false)
          }}
        >
          <Input
            value={newLessonTitle}
            placeholder="New lesson title"
            aria-label="New lesson title"
            onChange={(e) => setNewLessonTitle(e.target.value)}
          />
          <Button type="submit" variant="ghost" tooltip="Add to the plan (Enter)">
            <span className="tiptap-button-text">+ Add</span>
          </Button>
          <Button type="button" variant="primary" showTooltip={false} onClick={() => addLesson(true)}>
            <span className="tiptap-button-text">Add &amp; write</span>
          </Button>
        </form>
      </div>
    </article>
  )
}
