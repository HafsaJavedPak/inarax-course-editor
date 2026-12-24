// The SQL that puts Arabic lessons beside the English ones in inara-next's database, where its own
// translations live: one generated_lessons row per lesson and language. Everything happens in one
// transaction that first checks the database is the one the export came from, and stops otherwise.

import type { ArabicLesson } from "@/lib/host-translation/arabic"

const quote = (text: string) => `'${text.replaceAll("'", "''")}'`
/** The platform's timestamps have no time zone; they are UTC. */
const timestamp = (iso: string) => quote(new Date(iso).toISOString().replace("T", " ").replace("Z", ""))

export function arabicLessonsSql({
  courseId,
  lessons,
  replace = false,
  newId = () => crypto.randomUUID(),
}: {
  courseId: string
  lessons: readonly ArabicLesson[]
  /** Overwrite Arabic that is already there. Off: the script stops if any lesson has some. */
  replace?: boolean
  newId?: () => string
}): string {
  const rows = lessons.map(
    (l) => `(${quote(l.lessonId)}, ${quote(newId())}, ${quote(l.title)}, ${quote(JSON.stringify(l.content))}, ${l.wordCount ?? "NULL"}, ${timestamp(l.englishUpdatedAt)})`,
  )
  const refuseExisting = `
  SELECT count(*) INTO n FROM arabic_import a JOIN lessons l ON l.uuid = a.lesson_uuid
    JOIN generated_lessons g ON g.lesson_id = l.id AND g.language = 'Arabic';
  IF n > 0 THEN RAISE EXCEPTION '% lesson(s) already have Arabic. To overwrite it, make this file again with --replace', n; END IF;
`
  const overwrite = `
ON CONFLICT (lesson_id, language) DO UPDATE SET
  title = excluded.title, structured_content = excluded.structured_content, word_count = excluded.word_count,
  status = excluded.status, is_canonical = true, updated_at = excluded.updated_at`

  return `-- Arabic for ${lessons.length} lesson(s) of course ${courseId}. Made by the course editor (npm run arabic:sql).
-- Run it on a copy of the database first. It changes nothing if any check fails, and never touches the English.
BEGIN;
SET LOCAL standard_conforming_strings = on;

CREATE TEMP TABLE arabic_import (
  lesson_uuid uuid PRIMARY KEY, row_uuid uuid NOT NULL, title varchar(255) NOT NULL,
  content json NOT NULL, word_count int, english_updated_at timestamp NOT NULL
) ON COMMIT DROP;

INSERT INTO arabic_import VALUES
${rows.join(",\n")};

DO $check$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM arabic_import a WHERE NOT EXISTS (
    SELECT 1 FROM lessons l JOIN modules m ON m.id = l.module_id JOIN courses c ON c.id = m.course_id
    WHERE l.uuid = a.lesson_uuid AND c.uuid = ${quote(courseId)});
  IF n > 0 THEN RAISE EXCEPTION '% lesson(s) are not in this course in this database', n; END IF;

  -- Exports keep milliseconds, the database microseconds.
  SELECT count(*) INTO n FROM arabic_import a WHERE NOT EXISTS (
    SELECT 1 FROM lessons l JOIN generated_lessons g ON g.lesson_id = l.id AND g.language = 'English' AND g.is_canonical
    WHERE l.uuid = a.lesson_uuid AND g.updated_at BETWEEN a.english_updated_at - interval '1 millisecond' AND a.english_updated_at + interval '1 millisecond');
  IF n > 0 THEN RAISE EXCEPTION 'The English of % lesson(s) changed since the export. Export the course again and make this file again', n; END IF;
${replace ? "" : refuseExisting}END
$check$;

INSERT INTO generated_lessons (
  uuid, lesson_id, course_id, status, generated_text, structured_content, is_canonical,
  quiz_generated, quiz_generation_attempted, word_count, language, title, created_at, updated_at)
SELECT a.row_uuid, l.id, m.course_id, 'APPROVED', '', a.content, true, false, false, a.word_count, 'Arabic', a.title,
  now() AT TIME ZONE 'utc', now() AT TIME ZONE 'utc'
FROM arabic_import a JOIN lessons l ON l.uuid = a.lesson_uuid JOIN modules m ON m.id = l.module_id${replace ? overwrite : ""};

COMMIT;
`
}
