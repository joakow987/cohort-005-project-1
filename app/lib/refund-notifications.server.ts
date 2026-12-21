import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import { courses } from "~/db/schema";
import { sendStudentEnrollmentNotification } from "~/lib/enrollments.server";
import {
  findNotificationPerson,
  sendSafely,
  type NotificationPerson,
  type Notifications,
} from "~/lib/notifications.server";

// ─── Refund Notifications ───
// The Notifications an approved Refund Request causes beyond the buyer's
// decision: the Student's Enrollment ending (and the Instructor being told when
// they kept progress), and a Team Licence's Unclaimed Seats being lost. The
// refunds service decides what happened and calls these after it commits.

type Db = BetterSQLite3Database<typeof schema>;

/** An Enrollment an approved Refund Request ended. */
export type EndedEnrollment = {
  refundRequestId: number;
  userId: number;
  courseId: number;
  /** The Student kept lesson progress, so they are Lapsed. */
  lapsed: boolean;
};

/**
 * Tells the Student their Enrollment ended, caused by the Platform Admin who
 * approved the Refund Request. When they kept progress, they are Lapsed, so
 * the course's Instructor is told too (in-app only), with the Student as actor.
 */
export async function notifyEnrollmentEnded(
  db: Db,
  ended: EndedEnrollment,
  platformAdminId: number,
  notifications: Notifications
) {
  const course = db
    .select({
      id: courses.id,
      title: courses.title,
      slug: courses.slug,
      instructorId: courses.instructorId,
    })
    .from(courses)
    .where(eq(courses.id, ended.courseId))
    .get();
  const student = findNotificationPerson(db, ended.userId);
  if (!course || !student) return;

  await sendStudentEnrollmentNotification(
    notifications,
    "enrollment-ended",
    student,
    course,
    `enrollment-ended:${ended.refundRequestId}`,
    findNotificationPerson(db, platformAdminId)
  );

  if (!ended.lapsed) return;
  const instructor = findNotificationPerson(db, course.instructorId);
  if (!instructor) return;

  await sendSafely(
    notifications,
    {
      kind: "enrollment-lapsed",
      recipient: instructor,
      actor: student,
      data: {
        courseId: course.id,
        courseTitle: course.title,
        url: `/instructor/${course.id}/students`,
      },
    },
    `enrollment-lapsed:${ended.refundRequestId}`
  );
}

/**
 * Tells the Team Admin that an approved Refund Request lost some of their
 * Team Licence's Unclaimed Seats, caused by the Platform Admin who approved it.
 */
export async function notifyUnclaimedSeatsLost(
  notifications: Notifications,
  lost: {
    refundRequestId: number;
    recipient: NotificationPerson;
    actor: NotificationPerson | undefined;
    courseTitle: string;
    seatsLost: number;
  }
) {
  await sendSafely(
    notifications,
    {
      kind: "unclaimed-seats-lost",
      recipient: lost.recipient,
      actor: lost.actor,
      data: {
        refundRequestId: lost.refundRequestId,
        courseTitle: lost.courseTitle,
        seatsLost: lost.seatsLost,
        url: "/team",
      },
    },
    `unclaimed-seats-lost:${lost.refundRequestId}`
  );
}
