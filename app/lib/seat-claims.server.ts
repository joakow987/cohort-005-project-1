import { and, count, eq, isNull } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import { coupons, courses, enrollments, purchases } from "~/db/schema";
import {
  enrollStudentInTransaction,
  isEnrolled,
  notifyInstructorOfEnrollment,
  notifyStudentOfGrantedEnrollment,
  type EnrollmentCourse,
} from "~/lib/enrollments.server";
import { getSeatAvailability } from "~/lib/refunds.server";
import type { Email } from "~/lib/mailer.server";
import {
  sendSafely,
  findNotificationPerson,
  type Notifications,
} from "~/lib/notifications.server";
import { seatNoun } from "~/lib/utils";

// ─── Seat claims ───
// A Student claiming a Seat on a Team Licence, which gives them an Enrollment
// through the Enrollment service. See GLOSSARY.md for the language.
//
// Every function takes the database first, so tests can hand in an in-memory
// one. Uses positional parameters (project convention).

export type Db = BetterSQLite3Database<typeof schema>;

type Seat = typeof coupons.$inferSelect;
type Enrollment = typeof enrollments.$inferSelect;

export const SEAT_ON_HOLD =
  "This Seat can't be claimed right now. Ask the person who shared it with you.";
export const SEAT_REFUNDED =
  "This Seat is no longer available. Ask the person who shared it with you.";

export type ClaimSeatResult =
  | {
      ok: true;
      seat: Seat;
      enrollment: Enrollment;
      course: EnrollmentCourse;
      /** The Team Admin's Seat claim email, when there is a Team Admin to tell. */
      teamAdminEmail?: Email;
      enrollmentEmail: Email;
    }
  | { ok: false; error: string };

/**
 * Claims a Seat, then sends the Seat claim Notification to the Team Admin who
 * bought the Team Licence and the new Enrollment Notification to the course's
 * Instructor. A Notification failure is logged and never fails the claim.
 */
export async function claimSeat(
  db: Db,
  seatCode: string,
  studentId: number,
  studentCountry: string,
  now: Date,
  notifications: Notifications
): Promise<ClaimSeatResult> {
  const result = claimSeatInTransaction(
    db,
    seatCode,
    studentId,
    studentCountry,
    now
  );
  if (!result.ok) return result;

  const teamAdminEmail = await notifyTeamAdmin(db, result.seat, notifications);
  await notifyStudentOfGrantedEnrollment(
    db,
    result.enrollment,
    result.course,
    notifications
  );
  await notifyInstructorOfEnrollment(db, result.enrollment, notifications);
  return { ...result, teamAdminEmail };
}

function claimSeatInTransaction(
  db: Db,
  seatCode: string,
  studentId: number,
  studentCountry: string,
  now: Date
): ClaimSeatResult {
  return db.transaction((tx): ClaimSeatResult => {
    const seat = tx
      .select()
      .from(coupons)
      .where(eq(coupons.code, seatCode))
      .get();
    if (!seat) {
      return { ok: false, error: "Seat not found" };
    }

    if (seat.redeemedByUserId !== null) {
      return { ok: false, error: "This Seat has already been claimed" };
    }

    const availability = getSeatAvailability(tx, seat);
    if (availability === "on_hold") {
      return { ok: false, error: SEAT_ON_HOLD };
    }
    if (availability === "refunded") {
      return { ok: false, error: SEAT_REFUNDED };
    }

    if (isEnrolled(tx, studentId, seat.courseId)) {
      return { ok: false, error: "You are already enrolled in this course" };
    }

    const purchase = tx
      .select({ country: purchases.country })
      .from(purchases)
      .where(eq(purchases.id, seat.purchaseId))
      .get();
    if (purchase?.country && purchase.country !== studentCountry) {
      return {
        ok: false,
        error:
          "This Seat can only be claimed from the same country as the Team Licence was bought in",
      };
    }

    const enrolled = enrollStudentInTransaction(
      tx,
      studentId,
      seat.courseId,
      now
    );
    if (!enrolled.ok) return enrolled;

    const claimed = tx
      .update(coupons)
      .set({ redeemedByUserId: studentId, redeemedAt: now.toISOString() })
      .where(eq(coupons.id, seat.id))
      .returning()
      .get();

    return {
      ok: true,
      seat: claimed,
      enrollment: enrolled.enrollment,
      course: enrolled.course,
      enrollmentEmail: enrolled.email,
    };
  });
}

/**
 * Sends the Team Admin's Seat claim Notification and returns the email for
 * the route to send, or undefined when there is no Team Admin to tell.
 */
async function notifyTeamAdmin(
  db: Db,
  seat: Seat,
  notifications: Notifications
): Promise<Email | undefined> {
  if (seat.redeemedByUserId === null) return undefined;

  const purchase = db
    .select({ userId: purchases.userId })
    .from(purchases)
    .where(eq(purchases.id, seat.purchaseId))
    .get();
  const course = db
    .select({ title: courses.title })
    .from(courses)
    .where(eq(courses.id, seat.courseId))
    .get();
  const recipient = purchase && findNotificationPerson(db, purchase.userId);
  const actor = findNotificationPerson(db, seat.redeemedByUserId);
  if (!recipient || !actor || !course) return undefined;

  const seatsLeft = countSeatsLeft(db, seat.purchaseId);
  await sendSafely(
    notifications,
    {
      kind: "seat-claimed",
      recipient,
      actor,
      data: {
        seatId: seat.id,
        courseId: seat.courseId,
        courseTitle: course.title,
        seatsLeft,
        url: "/team",
      },
    },
    `seat-claimed:${seat.id}`
  );

  return {
    to: recipient.email,
    subject: `A Seat on ${course.title} was claimed`,
    body: [
      `Hi ${recipient.name},`,
      "",
      `${actor.name} claimed a Seat on your Team Licence for "${course.title}". ${seatsLeft} ${seatNoun(seatsLeft)} left.`,
      "",
      "— The Cadence team",
    ].join("\n"),
  };
}

/** Seats on a Team Licence nobody has claimed and that weren't refunded. */
function countSeatsLeft(db: Db, purchaseId: number) {
  const row = db
    .select({ seatsLeft: count() })
    .from(coupons)
    .where(
      and(
        eq(coupons.purchaseId, purchaseId),
        isNull(coupons.redeemedByUserId),
        isNull(coupons.refundedAt)
      )
    )
    .get();
  return row?.seatsLeft ?? 0;
}
