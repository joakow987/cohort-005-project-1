import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import { and, eq } from "drizzle-orm";
import { courses, enrollments, users } from "~/db/schema";
import {
  sendSafely,
  findNotificationPerson,
  type NotificationPerson,
  type Notifications,
} from "~/lib/notifications.server";
import type { Email } from "~/lib/mailer.server";

// ─── Enrollments ───
// Giving a Student an Enrollment on a course, whether it came from an
// Individual Purchase or a Claimed Seat. See GLOSSARY.md for the language and
// docs/adr/0004 for why an Enrollment is not tied to a Purchase.
//
// Every function takes the database first, so tests can hand in an in-memory
// one. Uses positional parameters (project convention).

export type Db = BetterSQLite3Database<typeof schema>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Queryable = Db | Tx;

type Enrollment = typeof enrollments.$inferSelect;

/** The course an Enrollment is on, as the Enrollment notifications name it. */
export type EnrollmentCourse = { id: number; title: string; slug: string };

/** Whether the Student has an Enrollment on the course right now. */
export function isEnrolled(
  db: Queryable,
  studentId: number,
  courseId: number
): boolean {
  return !!db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(eq(enrollments.userId, studentId), eq(enrollments.courseId, courseId))
    )
    .get();
}

export type EnrollResult =
  | {
      ok: true;
      enrollment: Enrollment;
      course: EnrollmentCourse;
      email: Email;
    }
  | { ok: false; error: string };

/**
 * Gives the Student an Enrollment, then sends the Student their
 * Enrollment-granted Notification and the Instructor the new Enrollment
 * Notification. The returned email is the Student's, for the caller to send
 * once. A Notification failure is logged and never fails the Enrollment.
 */
export async function enrollStudent(
  db: Db,
  studentId: number,
  courseId: number,
  now: Date,
  notifications: Notifications
): Promise<EnrollResult> {
  const result = enrollStudentInTransaction(db, studentId, courseId, now);
  if (result.ok) {
    await notifyStudentOfGrantedEnrollment(
      db,
      result.enrollment,
      result.course,
      notifications
    );
    await notifyInstructorOfEnrollment(db, result.enrollment, notifications);
  }
  return result;
}

/**
 * The write half of `enrollStudent`, for callers that enrol inside their own
 * transaction. Once that transaction commits, they must call
 * `notifyStudentOfGrantedEnrollment` and `notifyInstructorOfEnrollment` with
 * the new Enrollment.
 */
export function enrollStudentInTransaction(
  db: Queryable,
  studentId: number,
  courseId: number,
  now: Date
): EnrollResult {
  if (isEnrolled(db, studentId, courseId)) {
    return { ok: false, error: "You are already enrolled in this course" };
  }

  const course = db
    .select({ id: courses.id, title: courses.title, slug: courses.slug })
    .from(courses)
    .where(eq(courses.id, courseId))
    .get();
  if (!course) {
    return { ok: false, error: "Course not found" };
  }

  const student = db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, studentId))
    .get();
  if (!student) {
    return { ok: false, error: "Student not found" };
  }

  const enrollment = db
    .insert(enrollments)
    .values({ userId: studentId, courseId, enrolledAt: now.toISOString() })
    .returning()
    .get();

  return {
    ok: true,
    enrollment,
    course,
    email: {
      to: student.email,
      subject: `You're enrolled in ${course.title}`,
      body: [
        "Hi there,",
        "",
        `You're enrolled in "${course.title}". You can start watching now.`,
        "",
        "— The Cadence team",
      ].join("\n"),
    },
  };
}

/**
 * Sends one of the Student's own Enrollment Notifications (granted or ended),
 * naming the course and linking to it. `actor` is who caused it, when someone
 * did (the Platform Admin who approved a Refund Request).
 */
export async function sendStudentEnrollmentNotification(
  notifications: Notifications,
  kind: "enrollment-granted" | "enrollment-ended",
  recipient: NotificationPerson,
  course: EnrollmentCourse,
  idempotencyKey: string,
  actor?: NotificationPerson
) {
  await sendSafely(
    notifications,
    {
      kind,
      recipient,
      actor,
      data: {
        courseId: course.id,
        courseTitle: course.title,
        url: `/courses/${course.slug}`,
      },
    },
    idempotencyKey
  );
}

/**
 * Sends the Student their Enrollment-granted Notification, naming the course.
 */
export async function notifyStudentOfGrantedEnrollment(
  db: Db,
  enrollment: Enrollment,
  course: EnrollmentCourse,
  notifications: Notifications
) {
  const recipient = findNotificationPerson(db, enrollment.userId);
  if (!recipient) return;

  await sendStudentEnrollmentNotification(
    notifications,
    "enrollment-granted",
    recipient,
    course,
    `enrollment-granted:${enrollment.id}`
  );
}

/**
 * Sends the new Enrollment Notification to the course's Instructor. Their
 * new-Enrollment switch is off by default, so they opt in; Knock applies it.
 */
export async function notifyInstructorOfEnrollment(
  db: Db,
  enrollment: Enrollment,
  notifications: Notifications
) {
  const course = db
    .select({ title: courses.title, instructorId: courses.instructorId })
    .from(courses)
    .where(eq(courses.id, enrollment.courseId))
    .get();
  if (!course) return;
  const recipient = findNotificationPerson(db, course.instructorId);
  const actor = findNotificationPerson(db, enrollment.userId);
  if (!recipient || !actor) return;

  await sendSafely(
    notifications,
    {
      kind: "new-enrollment",
      recipient,
      actor,
      data: {
        enrollmentId: enrollment.id,
        courseId: enrollment.courseId,
        courseTitle: course.title,
        url: `/instructor/${enrollment.courseId}/students`,
      },
    },
    `enrollment:${enrollment.id}`
  );
}
