import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData, type TestDb } from "~/test/setup";
import * as schema from "~/db/schema";
import { UserRole } from "~/db/schema";
import { setCurrentUserId } from "~/lib/session";
import { createAccess } from "~/lib/access.server";

// Seam under test: createAccess({ db, resolveCountry }). The database is a
// real in-memory SQLite database; only the country lookup is stubbed.

let db: TestDb;
let currentCountry: string | null;
let access: ReturnType<typeof createAccess>;

let student: typeof schema.users.$inferSelect;
let instructor: typeof schema.users.$inferSelect;
let admin: typeof schema.users.$inferSelect;
let course: typeof schema.courses.$inferSelect;

beforeEach(() => {
  db = createTestDb();
  const base = seedBaseData(db);
  student = base.user;
  instructor = base.instructor;
  course = base.course;
  admin = db
    .insert(schema.users)
    .values({
      name: "Pat Admin",
      email: "pat.admin@example.com",
      role: UserRole.Admin,
    })
    .returning()
    .get();

  // A discounted, PPP-enabled course, so the country check can apply.
  db.update(schema.courses)
    .set({ price: 4900, pppEnabled: true })
    .where(eq(schema.courses.id, course.id))
    .run();

  currentCountry = "US";
  access = createAccess({
    db,
    resolveCountry: async () => currentCountry,
  });
});

// ─── Fixtures ───

function enroll(userId: number) {
  db.insert(schema.enrollments)
    .values({
      userId,
      courseId: course.id,
      enrolledAt: new Date().toISOString(),
    })
    .run();
}

function buy(
  userId: number,
  country: string | null,
  createdAt: string = new Date().toISOString()
) {
  db.insert(schema.purchases)
    .values({
      userId,
      courseId: course.id,
      amountPaid: 4900,
      country,
      createdAt,
    })
    .run();
}

/** A Request carrying a signed session cookie for the user, or none when null. */
async function requestAs(userId: number | null) {
  const headers = new Headers();
  if (userId !== null) {
    const setCookie = await setCurrentUserId(
      new Request("http://localhost/"),
      userId
    );
    headers.set("Cookie", setCookie.split(";")[0]);
  }
  return new Request(`http://localhost/courses/${course.slug}`, { headers });
}

// ─── Content access table ───

describe("content access", () => {
  it("lets an enrolled student read the content", async () => {
    enroll(student.id);
    buy(student.id, "US");

    const result = await access.getAccess(await requestAs(student.id), course.id);

    expect(result.enrolled).toBe(true);
    expect(result.pppBlocked).toBe(false);
    expect(result.canViewContent).toBe(true);
  });

  it("lets the course's instructor read the content without enrollment", async () => {
    const result = await access.getAccess(
      await requestAs(instructor.id),
      course.id
    );

    expect(result.isCourseStaff).toBe(true);
    expect(result.canViewContent).toBe(true);
  });

  it("lets an admin read any course as course staff", async () => {
    const result = await access.getAccess(await requestAs(admin.id), course.id);

    expect(result.isCourseStaff).toBe(true);
    expect(result.canViewContent).toBe(true);
  });

  it("blocks an enrolled student whose discounted purchase is from another country", async () => {
    enroll(student.id);
    buy(student.id, "IN");
    currentCountry = "US";

    const result = await access.getAccess(await requestAs(student.id), course.id);

    expect(result.pppBlocked).toBe(true);
    expect(result.pppBlockedCountry).toBe("US");
    expect(result.canViewContent).toBe(false);
  });

  it("checks the country against the newest purchase when a student has two", async () => {
    enroll(student.id);
    buy(student.id, "IN", "2026-01-01T00:00:00.000Z");
    buy(student.id, "US", "2026-02-01T00:00:00.000Z");
    currentCountry = "US";

    const result = await access.getAccess(await requestAs(student.id), course.id);

    expect(result.pppBlocked).toBe(false);
    expect(result.canViewContent).toBe(true);
  });

  it("gives a signed-out visitor no content", async () => {
    const result = await access.getAccess(await requestAs(null), course.id);

    expect(result.userId).toBeNull();
    expect(result.canViewContent).toBe(false);
  });

  it("gives a non-enrolled student no content", async () => {
    const result = await access.getAccess(await requestAs(student.id), course.id);

    expect(result.enrolled).toBe(false);
    expect(result.canViewContent).toBe(false);
  });
});

// ─── Decision records ───

describe("ADR 0004: an enrollment is not tied to a purchase", () => {
  it("gives an enrolled student with no purchase access", async () => {
    enroll(student.id);
    currentCountry = "IN";

    const result = await access.getAccess(await requestAs(student.id), course.id);

    expect(result.enrolled).toBe(true);
    expect(result.canViewContent).toBe(true);
  });
});

describe("ADR 0009: course staff are exempt from the country check", () => {
  it("lets the course's instructor read even when their own discounted purchase is from elsewhere", async () => {
    enroll(instructor.id);
    buy(instructor.id, "IN");
    currentCountry = "US";

    const result = await access.getAccess(
      await requestAs(instructor.id),
      course.id
    );

    expect(result.pppBlocked).toBe(false);
    expect(result.canViewContent).toBe(true);
  });
});

describe("ADR 0012: an unknown country pays full price", () => {
  it("does not block an enrolled student whose country cannot be determined", async () => {
    enroll(student.id);
    buy(student.id, "IN");
    currentCountry = null;

    const result = await access.getAccess(await requestAs(student.id), course.id);

    expect(result.pppBlocked).toBe(false);
    expect(result.canViewContent).toBe(true);
  });
});

// ─── Guard outcomes ───

describe("requireContentAccess", () => {
  it("rejects a signed-out visitor with 401", async () => {
    const thrown = await access
      .requireContentAccess(await requestAs(null), course.id)
      .catch((error: unknown) => error);

    expect(thrown).toMatchObject({
      data: "Select a user from the DevUI panel.",
      init: { status: 401 },
    });
  });

  it("rejects a non-enrolled student with 403", async () => {
    const thrown = await access
      .requireContentAccess(await requestAs(student.id), course.id)
      .catch((error: unknown) => error);

    expect(thrown).toMatchObject({
      data: "You must be enrolled in this course.",
      init: { status: 403 },
    });
  });
});

// ─── Shared guards ───

async function otherInstructor() {
  return db
    .insert(schema.users)
    .values({
      name: "Other Instructor",
      email: "other.instructor@example.com",
      role: UserRole.Instructor,
    })
    .returning()
    .get();
}

describe("requireAdmin", () => {
  it("rejects a signed-out visitor with 401", async () => {
    const thrown = await access
      .requireAdmin(await requestAs(null))
      .catch((error: unknown) => error);

    expect(thrown).toMatchObject({
      data: "Select a user from the DevUI panel.",
      init: { status: 401 },
    });
  });

  it("rejects a student with 403", async () => {
    const thrown = await access
      .requireAdmin(await requestAs(student.id))
      .catch((error: unknown) => error);

    expect(thrown).toMatchObject({
      data: "Only Platform Admins can access this page.",
      init: { status: 403 },
    });
  });

  it("rejects an instructor with 403", async () => {
    const thrown = await access
      .requireAdmin(await requestAs(instructor.id))
      .catch((error: unknown) => error);

    expect(thrown).toMatchObject({ init: { status: 403 } });
  });

  it("lets an admin through", async () => {
    const result = await access.requireAdmin(await requestAs(admin.id));

    expect(result.userId).toBe(admin.id);
    expect(result.user.role).toBe(UserRole.Admin);
  });
});

describe("requireInstructor", () => {
  it("rejects a signed-out visitor with 401", async () => {
    const thrown = await access
      .requireInstructor(await requestAs(null))
      .catch((error: unknown) => error);

    expect(thrown).toMatchObject({
      data: "Select a user from the DevUI panel.",
      init: { status: 401 },
    });
  });

  it("rejects a student with 403", async () => {
    const thrown = await access
      .requireInstructor(await requestAs(student.id))
      .catch((error: unknown) => error);

    expect(thrown).toMatchObject({
      data: "Only instructors can access this page.",
      init: { status: 403 },
    });
  });

  it("rejects an admin with 403", async () => {
    const thrown = await access
      .requireInstructor(await requestAs(admin.id))
      .catch((error: unknown) => error);

    expect(thrown).toMatchObject({ init: { status: 403 } });
  });

  it("lets an instructor through", async () => {
    const result = await access.requireInstructor(
      await requestAs(instructor.id)
    );

    expect(result.userId).toBe(instructor.id);
  });
});

describe("requireCourseStaff", () => {
  it("rejects a signed-out visitor with 401", async () => {
    const thrown = await access
      .requireCourseStaff(await requestAs(null), course.id)
      .catch((error: unknown) => error);

    expect(thrown).toMatchObject({
      data: "Select a user from the DevUI panel.",
      init: { status: 401 },
    });
  });

  it("rejects a student with 403", async () => {
    enroll(student.id);
    const thrown = await access
      .requireCourseStaff(await requestAs(student.id), course.id)
      .catch((error: unknown) => error);

    expect(thrown).toMatchObject({
      data: "Only this course's instructor can do that.",
      init: { status: 403 },
    });
  });

  it("rejects an instructor who does not own the course with 403", async () => {
    const stranger = await otherInstructor();
    const thrown = await access
      .requireCourseStaff(await requestAs(stranger.id), course.id)
      .catch((error: unknown) => error);

    expect(thrown).toMatchObject({ init: { status: 403 } });
  });

  it("lets the owning instructor through without an enrollment", async () => {
    const result = await access.requireCourseStaff(
      await requestAs(instructor.id),
      course.id
    );

    expect(result.isCourseStaff).toBe(true);
    expect(result.isOwningInstructor).toBe(true);
  });

  it("lets an admin through on any course", async () => {
    const result = await access.requireCourseStaff(
      await requestAs(admin.id),
      course.id
    );

    expect(result.isCourseStaff).toBe(true);
    expect(result.isAdmin).toBe(true);
  });

  it("does not run the country lookup", async () => {
    let lookups = 0;
    access = createAccess({
      db,
      resolveCountry: async () => {
        lookups += 1;
        return currentCountry;
      },
    });

    await access.requireCourseStaff(await requestAs(instructor.id), course.id);

    expect(lookups).toBe(0);
  });
});
