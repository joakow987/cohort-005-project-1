import { describe, it, expect, vi, afterEach } from "vitest";
import { notificationDataSchemas } from "~/lib/notification-feed";
import {
  chooseNotifications,
  sendSafely,
  type Notification,
} from "./notifications.server";
import { fakeNotifications } from "./notifications.fake.server";
import { KNOCK_WORKFLOWS } from "./notifications.knock.server";

const ada = { id: 1, name: "Ada", email: "ada@example.com", avatarUrl: null };
const grace = { id: 2, name: "Grace", email: "grace@example.com", avatarUrl: null };

const approved: Notification = {
  kind: "refund-approved",
  recipient: ada,
  data: {
    refundRequestId: 9,
    courseTitle: "Intro to Video",
    purchaseKind: "individual_purchase",
    amount: "£20.00",
    decisionNote: null,
    url: "/account/refunds/9",
  },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a retry of the same event", () => {
  it("sends no second Notification to the same person", async () => {
    const notifications = fakeNotifications();

    await notifications.send(approved, "refund-approved:9");
    await notifications.send(approved, "refund-approved:9");

    expect(notifications.sent).toHaveLength(1);
    expect(notifications.feedOf(ada.id)).toHaveLength(1);
  });

  it("still notifies a different person under the same event key", async () => {
    const notifications = fakeNotifications();

    await notifications.send(approved, "refund-approved:9");
    await notifications.send(
      { ...approved, recipient: grace },
      "refund-approved:9"
    );

    expect(notifications.feedOf(ada.id)).toHaveLength(1);
    expect(notifications.feedOf(grace.id)).toHaveLength(1);
  });
});

describe("a failed send", () => {
  it("is logged and never throws, so the caused action still completes", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const notifications = fakeNotifications();
    notifications.failWith(new Error("Knock is down"));

    await expect(
      sendSafely(notifications, approved, "refund-approved:9")
    ).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("refund-approved:9"),
      "Knock is down"
    );
  });
});

describe("running without a Knock key", () => {
  it("chooses the logging adapter: no feed credentials, and sends are accepted", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const notifications = await chooseNotifications({});

    await expect(notifications.feedCredentials(ada.id)).resolves.toBeNull();
    await expect(
      notifications.send(approved, "refund-approved:9")
    ).resolves.toBeUndefined();
    await expect(notifications.getPreferences(ada.id)).resolves.toBeNull();
  });

  it("falls back to the logging adapter when Knock is set but misconfigured", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    const notifications = await chooseNotifications({
      KNOCK_SECRET_API_KEY: "sk_test_placeholder",
    });

    await expect(notifications.feedCredentials(ada.id)).resolves.toBeNull();
  });
});

describe("Knock workflow names", () => {
  it("are defined once, with one workflow for every Notification kind", () => {
    const kinds = Object.keys(notificationDataSchemas).sort();
    const workflowKinds = KNOCK_WORKFLOWS.map((w) => w.kind).sort();

    expect(workflowKinds).toEqual(kinds);
    expect(new Set(KNOCK_WORKFLOWS.map((w) => w.key)).size).toBe(kinds.length);
  });
});
