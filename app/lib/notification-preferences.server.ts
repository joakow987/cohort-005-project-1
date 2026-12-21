import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { eq } from "drizzle-orm";
import * as schema from "~/db/schema";
import { courses, users } from "~/db/schema";
import {
  DEFAULT_FEED_PREFERENCES,
  NOTIFICATION_CATEGORIES,
  type FeedPreferences,
  type NotificationCategory,
  type NotificationPreferences,
} from "~/lib/notification-preferences";
import {
  NOTIFICATION_PERSON_COLUMNS,
  tolerateNotificationFailure,
  type NotificationPerson,
  type Notifications,
} from "~/lib/notifications.server";

// ─── User sync and Notification preferences ───
// Keeps Cadence's users in sync with the Notifications port, and reads and
// changes which Notification categories reach each person's feed.

function defaultPreferences(): NotificationPreferences {
  const set: NotificationPreferences = {};
  for (const category of NOTIFICATION_CATEGORIES) {
    set[category] = { feed: DEFAULT_FEED_PREFERENCES[category] };
  }
  return set;
}

/** Whether the stored set holds no Cadence category at all. */
function hasNoPreferences(stored: NotificationPreferences | null) {
  return !stored || Object.keys(stored).length === 0;
}

/**
 * Sends the person's name, email and avatar, and writes the default
 * preferences if they have none yet. Never throws: a failure is logged, so
 * signup, settings and seeding still succeed.
 */
export async function syncUser(
  notifications: Notifications,
  person: NotificationPerson
): Promise<void> {
  await tolerateNotificationFailure(
    `Could not sync user ${person.id}`,
    undefined,
    async () => {
      await notifications.identifyUser(person);
      const existing = await notifications.getPreferences(person.id);
      if (hasNoPreferences(existing)) {
        await notifications.mergePreferences(person.id, defaultPreferences());
      }
    }
  );
}

/**
 * Syncs every user in the database, one at a time, for the seed and the
 * one-off backfill. Returns how many users it went through. A failure for one
 * user is logged and the rest still sync.
 */
export async function syncAllUsers(
  db: Db,
  notifications: Notifications
): Promise<number> {
  const everyone = db.select(NOTIFICATION_PERSON_COLUMNS).from(users).all();
  for (const person of everyone) {
    await syncUser(notifications, person);
  }
  return everyone.length;
}

/** Each category's feed switch for the person, defaults filling the gaps. */
export async function getFeedPreferences(
  notifications: Notifications,
  userId: number
): Promise<FeedPreferences> {
  const stored = await notifications.getPreferences(userId);
  const feedPreferences = { ...DEFAULT_FEED_PREFERENCES };
  for (const category of NOTIFICATION_CATEGORIES) {
    const feed = stored?.[category]?.feed;
    if (feed !== undefined) feedPreferences[category] = feed;
  }
  return feedPreferences;
}

/**
 * Turns one category's feed switch on or off, leaving the rest of the
 * person's set alone. A person with no set yet gets the defaults written with
 * the change. Throws when the port fails, so the caller can tell the person.
 */
export async function setFeedPreference(
  notifications: Notifications,
  userId: number,
  category: NotificationCategory,
  enabled: boolean
): Promise<void> {
  const existing = await notifications.getPreferences(userId);
  const base = hasNoPreferences(existing) ? defaultPreferences() : {};
  await notifications.mergePreferences(userId, {
    ...base,
    [category]: { feed: enabled },
  });
}

type Db = BetterSQLite3Database<typeof schema>;

/** The switches only someone who owns a course sees. */
const INSTRUCTOR_SWITCHES: NotificationCategory[] = [
  "instructorNewEnrollments",
  "enrollmentLapses",
];

/**
 * The switches the person sees on /settings, in display order. Everyone sees
 * the shared switches; someone who owns a course also sees the Instructor
 * switches.
 */
export function visibleNotificationCategories(
  db: Db,
  userId: number
): NotificationCategory[] {
  const ownsCourse = !!db
    .select({ id: courses.id })
    .from(courses)
    .where(eq(courses.instructorId, userId))
    .get();

  return NOTIFICATION_CATEGORIES.filter(
    (category) => ownsCourse || !INSTRUCTOR_SWITCHES.includes(category)
  );
}
