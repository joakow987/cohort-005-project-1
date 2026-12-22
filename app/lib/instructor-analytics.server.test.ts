import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData, type TestDb } from "~/test/setup";
import * as schema from "~/db/schema";
import { markdown } from "~/lib/text";
import { UserRole } from "~/db/schema";
import {
  buildRefundExposure,
  loadInstructorAnalytics,
  type AnalyticsQuery,
} from "~/lib/instructor-analytics.server";

// Pinned so window arithmetic (refund windows, range cut-offs) is repeatable.
const NOW = new Date("2026-06-15T12:00:00.000Z");

function daysAgo(days: number) {
  return new Date(NOW.getTime() - days * 86_400_000).toISOString();
}

let db: TestDb;
let student: typeof schema.users.$inferSelect;
let instructorA: typeof schema.users.$inferSelect;
let courseA: typeof schema.courses.$inferSelect;
let instructorB: typeof schema.users.$inferSelect;
let courseB: typeof schema.courses.$inferSelect;
let admin: typeof schema.users.$inferSelect;

function addPurchase(
  courseId: number,
  amountPaid: number,
  createdAt: string,
  userId = student.id
) {
  db.insert(schema.purchases)
    .values({ userId, courseId, amountPaid, createdAt })
    .run();
}

function query(overrides: Partial<AnalyticsQuery> = {}): AnalyticsQuery {
  return {
    viewer: { userId: instructorA.id, isAdmin: false },
    range: "all",
    tab: "overview",
    requestedInstructorId: null,
    requestedCourseId: null,
    ...overrides,
  };
}

function load(q: AnalyticsQuery) {
  return loadInstructorAnalytics({ db, now: NOW }, q);
}

beforeEach(() => {
  db = createTestDb();
  const base = seedBaseData(db);
  student = base.user;
  instructorA = base.instructor;
  courseA = base.course;

  instructorB = db
    .insert(schema.users)
    .values({
      name: "Other Instructor",
      email: "other@example.com",
      role: UserRole.Instructor,
    })
    .returning()
    .get();

  courseB = db
    .insert(schema.courses)
    .values({
      title: "Other Course",
      slug: "other-course",
      description: "Someone else's course",
      salesCopy: markdown("Sales copy for the other course."),
      instructorId: instructorB.id,
      categoryId: base.category.id,
      status: schema.CourseStatus.Published,
    })
    .returning()
    .get();

  admin = db
    .insert(schema.users)
    .values({
      name: "Pat Admin",
      email: "pat@example.com",
      role: UserRole.Admin,
    })
    .returning()
    .get();

  // Instructor A: 2 days ago (in every range, inside the refund window),
  // 10 days ago (inside the window, outside 7d), 20 days ago (outside the window).
  addPurchase(courseA.id, 10_000, daysAgo(2));
  addPurchase(courseA.id, 5_000, daysAgo(10));
  addPurchase(courseA.id, 3_000, daysAgo(20));
  // Instructor B: one recent sale on a course A must never see.
  addPurchase(courseB.id, 7_000, daysAgo(1));
});

describe("loadInstructorAnalytics: scoping", () => {
  it("pins an instructor to their own figures, ignoring a requested instructor", () => {
    const result = load(
      query({ requestedInstructorId: instructorB.id })
    );

    expect(result.instructorId).toBe(instructorA.id);
    expect(result.summary.grossCents).toBe(18_000);
    expect(result.summary.purchaseCount).toBe(3);
  });

  it("lets an admin pick one instructor", () => {
    const result = load(
      query({
        viewer: { userId: admin.id, isAdmin: true },
        requestedInstructorId: instructorB.id,
      })
    );

    expect(result.instructorId).toBe(instructorB.id);
    expect(result.summary.grossCents).toBe(7_000);
    expect(result.summary.purchaseCount).toBe(1);
  });

  it("shows platform-wide figures to an admin with no instructor picked", () => {
    const result = load(
      query({
        viewer: { userId: admin.id, isAdmin: true },
        requestedInstructorId: null,
      })
    );

    expect(result.instructorId).toBeNull();
    expect(result.summary.grossCents).toBe(25_000);
    expect(result.summary.purchaseCount).toBe(4);
    expect(result.instructors.map((i) => i.id).sort()).toEqual(
      [instructorA.id, instructorB.id].sort()
    );
  });

  it("does not hand an instructor a course they do not own as the selected course", () => {
    const result = load(query({ requestedCourseId: courseB.id }));

    expect(result.selectedCourseId).toBeNull();
    expect(result.progress).toBeNull();
    expect(result.funnel).toBeNull();
  });

  it("accepts an owned course as the selected course", () => {
    const result = load(query({ requestedCourseId: courseA.id }));

    expect(result.selectedCourseId).toBe(courseA.id);
    expect(result.progress).not.toBeNull();
  });
});

describe("loadInstructorAnalytics: range", () => {
  it("applies a 7-day range against the pinned clock", () => {
    const result = load(query({ range: "7d" }));

    expect(result.summary.grossCents).toBe(10_000);
    expect(result.summary.purchaseCount).toBe(1);
  });

  it("includes everything for all time", () => {
    const result = load(query({ range: "all" }));

    expect(result.summary.purchaseCount).toBe(3);
  });
});

describe("loadInstructorAnalytics: refund exposure", () => {
  it("counts only purchases still inside the 14-day refund window", () => {
    const { refundExposure } = load(query());

    // The 2-day and 10-day purchases are inside the window; the 20-day one is not.
    expect(refundExposure.purchaseCount).toBe(2);
    expect(refundExposure.grossCents).toBe(15_000);
    expect(refundExposure.closingTodayCount).toBe(0);
  });

  it("reports the most urgent purchase's days left as the course headline", () => {
    const { refundExposure } = load(query());

    expect(refundExposure.courses).toHaveLength(1);
    // The 10-day-old purchase closes in 4 days; the 2-day-old one in 12.
    expect(refundExposure.courses[0].daysLeft).toBe(4);
  });

  it("can exclude purchases with a 7-day range", () => {
    const { refundExposure } = load(query({ range: "7d" }));

    expect(refundExposure.purchaseCount).toBe(1);
    expect(refundExposure.grossCents).toBe(10_000);
  });
});

describe("buildRefundExposure", () => {
  const onDay = (iso: string) => `${iso}T10:00:00.000Z`;
  const row = (
    courseId: number,
    amountPaid: number,
    createdAt: string,
    title = `Course ${courseId}`
  ) => ({ courseId, title, amountPaid, createdAt });

  it("returns an empty exposure when there are no purchases", () => {
    const exposure = buildRefundExposure([], NOW, 0);

    expect(exposure).toEqual({
      grossCents: 0,
      netCents: 0,
      purchaseCount: 0,
      sharePercent: 0,
      closingTodayCount: 0,
      courses: [],
    });
  });

  it("counts a purchase made today as inside the window with the full days left", () => {
    const exposure = buildRefundExposure(
      [row(1, 10_000, onDay("2026-06-15"))],
      NOW,
      10_000
    );

    expect(exposure.purchaseCount).toBe(1);
    expect(exposure.courses[0].daysLeft).toBe(14);
  });

  it("flags purchases whose window closes today", () => {
    const exposure = buildRefundExposure(
      [row(1, 10_000, onDay("2026-06-01"))],
      NOW,
      10_000
    );

    expect(exposure.closingTodayCount).toBe(1);
    expect(exposure.courses[0].daysLeft).toBe(0);
  });

  it("drops purchases whose window has already closed", () => {
    const exposure = buildRefundExposure(
      [row(1, 10_000, onDay("2026-05-01"))],
      NOW,
      10_000
    );

    expect(exposure.purchaseCount).toBe(0);
    expect(exposure.courses).toEqual([]);
  });

  it("headlines each course with its most urgent purchase, not its newest", () => {
    const exposure = buildRefundExposure(
      [
        row(1, 4_000, onDay("2026-06-14")), // 13 days left
        row(1, 6_000, onDay("2026-06-01")), // 0 days left
      ],
      NOW,
      10_000
    );

    expect(exposure.courses).toHaveLength(1);
    expect(exposure.courses[0].purchaseCount).toBe(2);
    expect(exposure.courses[0].grossCents).toBe(10_000);
    expect(exposure.courses[0].daysLeft).toBe(0);
  });

  it("sorts courses by gross, biggest first", () => {
    const exposure = buildRefundExposure(
      [
        row(1, 1_000, onDay("2026-06-10")),
        row(2, 9_000, onDay("2026-06-10")),
      ],
      NOW,
      10_000
    );

    expect(exposure.courses.map((c) => c.courseId)).toEqual([2, 1]);
  });

  it("reports the exposed share of the range's gross, rounded", () => {
    const exposure = buildRefundExposure(
      [row(1, 2_500, onDay("2026-06-10"))],
      NOW,
      10_000
    );

    expect(exposure.sharePercent).toBe(25);
  });

  it("reports a zero share when the range has no revenue", () => {
    const exposure = buildRefundExposure(
      [row(1, 2_500, onDay("2026-06-10"))],
      NOW,
      0
    );

    expect(exposure.sharePercent).toBe(0);
  });
});
