// Entry point for the instructor analytics module. Routes and tests import
// from here; everything under lib/ is private.
import { db } from "~/db";
import {
  loadInstructorAnalytics,
  type AnalyticsDb,
  type AnalyticsQuery,
} from "./lib/instructor-analytics";

export {
  buildRefundExposure,
  REFUND_WINDOW_DAYS,
} from "./lib/instructor-analytics";
export type {
  AnalyticsDb,
  AnalyticsQuery,
  AnalyticsTab,
  CourseCountryRevenue,
  CourseFunnel,
  CourseProgressSummary,
  FunnelLesson,
  QuizPassRate,
  RefundExposure,
  RevenueSeries,
} from "./lib/instructor-analytics";

/**
 * Builds the analytics loader over a given database and clock. Tests pass an
 * in-memory database and a fixed clock; the app uses `instructorAnalytics`.
 */
export function createInstructorAnalytics(
  database: AnalyticsDb,
  clock: () => Date = () => new Date()
) {
  return {
    load(query: AnalyticsQuery) {
      return loadInstructorAnalytics({ db: database, now: clock() }, query);
    },
  };
}

/** The app's instance: the live database and the real clock. */
export const instructorAnalytics = createInstructorAnalytics(db);
