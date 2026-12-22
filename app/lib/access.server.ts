import { data } from "react-router";
import { eq, and, desc } from "drizzle-orm";
import { db as productionDb } from "~/db";
import {
  UserRole,
  users,
  courses,
  enrollments,
  purchases,
  coupons,
} from "~/db/schema";
import { getCurrentUserId } from "~/lib/session";
import { resolveCountry as resolveProductionCountry } from "~/lib/country.server";
import { checkPppAccess } from "~/lib/ppp";

// The access rules are built by createAccess, which is given its database and
// country lookup. Routes use the production instances exported at the bottom.

type AccessDb = typeof productionDb;

export type AccessDeps = {
  db: AccessDb;
  resolveCountry: (request: Request) => Promise<string | null>;
};

export type Access = {
  userId: number | null;
  user: typeof users.$inferSelect | undefined;
  isAdmin: boolean;
  /** The instructor who owns this specific course. */
  isOwningInstructor: boolean;
  /** Owning instructor or admin — the people who speak for the course. */
  isCourseStaff: boolean;
  enrolled: boolean;
  pppBlocked: boolean;
  pppBlockedCountry: string | null;
  pppPurchaseCountry: string | null;
  /**
   * May they read the course's content (lesson bodies, comments)?
   * Course staff always can. Students need an enrollment that isn't PPP-blocked.
   */
  canViewContent: boolean;
};

export function createAccess({ db, resolveCountry }: AccessDeps) {
  function getUserById(id: number) {
    return db.select().from(users).where(eq(users.id, id)).get();
  }

  function getCourseById(id: number) {
    return db.select().from(courses).where(eq(courses.id, id)).get();
  }

  function findEnrollment(userId: number, courseId: number) {
    return db
      .select()
      .from(enrollments)
      .where(
        and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId))
      )
      .get();
  }

  function isUserEnrolled(userId: number, courseId: number) {
    return !!findEnrollment(userId, courseId);
  }

  // The newest individual purchase (no seats attached), the same rule getRefundOffer uses.
  function findPurchase(userId: number, courseId: number) {
    const newestFirst = db
      .select()
      .from(purchases)
      .where(and(eq(purchases.userId, userId), eq(purchases.courseId, courseId)))
      .orderBy(desc(purchases.createdAt), desc(purchases.id))
      .all();

    return newestFirst.find(
      (purchase) =>
        !db
          .select()
          .from(coupons)
          .where(eq(coupons.purchaseId, purchase.id))
          .get()
    );
  }

  const SIGNED_OUT: Access = {
    userId: null,
    user: undefined,
    isAdmin: false,
    isOwningInstructor: false,
    isCourseStaff: false,
    enrolled: false,
    pppBlocked: false,
    pppBlockedCountry: null,
    pppPurchaseCountry: null,
    canViewContent: false,
  };

  // getAccess never throws — the lesson page needs to render a paywall preview for
  // signed-out and unenrolled visitors rather than erroring. The require* wrappers
  // are built on it for the routes that should just reject.
  async function getAccess(request: Request, courseId: number): Promise<Access> {
    const userId = await getCurrentUserId(request);
    if (!userId) return SIGNED_OUT;

    const user = getUserById(userId);
    if (!user) return SIGNED_OUT;

    const course = getCourseById(courseId);
    const isAdmin = user.role === UserRole.Admin;
    const isOwningInstructor = course?.instructorId === userId;
    const isCourseStaff = isAdmin || isOwningInstructor;
    const enrolled = isUserEnrolled(userId, courseId);

    // PPP only restricts students who bought at a discount — course staff are exempt.
    let ppp = {
      blocked: false,
      blockedCountry: null as string | null,
      purchaseCountry: null as string | null,
    };

    if (enrolled && !isCourseStaff && course) {
      const purchase = findPurchase(userId, courseId);
      const currentCountry = await resolveCountry(request);
      ppp = checkPppAccess(
        course.price,
        course.pppEnabled,
        purchase?.country ?? null,
        currentCountry
      );
    }

    return {
      userId,
      user,
      isAdmin,
      isOwningInstructor,
      isCourseStaff,
      enrolled,
      pppBlocked: ppp.blocked,
      pppBlockedCountry: ppp.blockedCountry,
      pppPurchaseCountry: ppp.purchaseCountry,
      canViewContent: isCourseStaff || (enrolled && !ppp.blocked),
    };
  }

  /**
   * Throws 401 unless someone is signed in. Returns their user id.
   */
  async function requireUserId(request: Request): Promise<number> {
    const userId = await getCurrentUserId(request);
    if (!userId) {
      throw data("Select a user from the DevUI panel.", { status: 401 });
    }
    return userId;
  }

  /**
   * Throws 401 when signed out, 403 when the user can't see the course's content.
   * Use in actions — loader guards don't protect actions.
   */
  async function requireContentAccess(
    request: Request,
    courseId: number
  ): Promise<Access> {
    const access = await getAccess(request, courseId);

    if (!access.userId) {
      throw data("Select a user from the DevUI panel.", { status: 401 });
    }

    if (!access.canViewContent) {
      throw data("You must be enrolled in this course.", { status: 403 });
    }

    return access;
  }

  /**
   * Throws unless the user is the course's own instructor, or an admin.
   */
  async function requireStaff(request: Request, courseId: number): Promise<Access> {
    const access = await getAccess(request, courseId);

    if (!access.userId) {
      throw data("Select a user from the DevUI panel.", { status: 401 });
    }

    if (!access.isCourseStaff) {
      throw data("Only this course's instructor can do that.", { status: 403 });
    }

    return access;
  }

  /**
   * Throws unless the user is an instructor or an admin, without tying them to a
   * particular course — for pages that span all of someone's courses.
   */
  async function requireInstructorOrAdmin(request: Request) {
    const userId = await requireUserId(request);
    const user = getUserById(userId);

    if (
      !user ||
      (user.role !== UserRole.Instructor && user.role !== UserRole.Admin)
    ) {
      throw data("Only instructors can access this page.", { status: 403 });
    }

    return { userId, user, isAdmin: user.role === UserRole.Admin };
  }

  /**
   * Throws unless the user is a Platform Admin. Signed-out requests get 401.
   */
  async function requireAdmin(request: Request) {
    const userId = await requireUserId(request);
    const user = getUserById(userId);

    if (!user || user.role !== UserRole.Admin) {
      throw data("Only Platform Admins can access this page.", { status: 403 });
    }

    return { userId, user };
  }

  /**
   * Throws unless the user is an instructor. Admins are rejected too.
   */
  async function requireInstructor(request: Request) {
    const userId = await requireUserId(request);
    const user = getUserById(userId);

    if (!user || user.role !== UserRole.Instructor) {
      throw data("Only instructors can access this page.", { status: 403 });
    }

    return { userId, user };
  }

  /**
   * Throws unless the user owns this course or is an admin. Checks role and
   * ownership only: no enrollment, purchase, or country lookups.
   */
  async function requireCourseStaff(request: Request, courseId: number) {
    const userId = await requireUserId(request);
    const user = getUserById(userId);
    const course = getCourseById(courseId);
    const isAdmin = user?.role === UserRole.Admin;
    const isOwningInstructor = course?.instructorId === userId;

    if (!user || !(isAdmin || isOwningInstructor)) {
      throw data("Only this course's instructor can do that.", { status: 403 });
    }

    return {
      userId,
      user,
      isAdmin,
      isOwningInstructor,
      isCourseStaff: true,
    };
  }

  return {
    getAccess,
    requireUserId,
    requireContentAccess,
    requireStaff,
    requireInstructorOrAdmin,
    requireAdmin,
    requireInstructor,
    requireCourseStaff,
  };
}

// Production instances. Routes import these names.
const production = createAccess({
  db: productionDb,
  resolveCountry: resolveProductionCountry,
});

export const {
  getAccess,
  requireUserId,
  requireContentAccess,
  requireStaff,
  requireInstructorOrAdmin,
  requireAdmin,
  requireInstructor,
  requireCourseStaff,
} = production;
