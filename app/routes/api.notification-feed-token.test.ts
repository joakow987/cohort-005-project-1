import { describe, it, expect, vi, beforeEach } from "vitest";
import { RouterContextProvider } from "react-router";
import { fakeNotifications, type FakeNotifications } from "~/lib/notifications.fake.server";
import { setCurrentUserId } from "~/lib/session";

// The token route asks the Notifications port for the person's feed
// credentials. The fake port stands in for the adapter (no Knock).
let port: FakeNotifications;
vi.mock("~/lib/notifications.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/notifications.server")>()),
  defaultNotifications: async () => port,
}));

const { loader } = await import("./api.notification-feed-token");

/** Calls the loader as a request carrying the session cookie for `userId`. */
async function callAs(userId: number | null) {
  const headers = new Headers();
  if (userId !== null) {
    const setCookie = await setCurrentUserId(
      new Request("http://localhost/"),
      userId
    );
    headers.set("Cookie", setCookie.split(";")[0]);
  }
  const url = new URL("http://localhost/api/notification-feed-token");
  return loader({
    request: new Request(url, { headers }),
    url,
    pattern: "/api/notification-feed-token",
    params: {},
    context: new RouterContextProvider(),
  });
}

/** Whether a thrown `data(...)` carries its response status in `init`. */
function hasInitStatus(error: object): error is { init: { status: number } } {
  if (!("init" in error)) return false;
  const init = error.init;
  return typeof init === "object" && init !== null && "status" in init && typeof init.status === "number";
}

/** The thrown response from the loader, or fails if it returned normally. */
async function thrownStatus(promise: Promise<unknown>): Promise<number> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Response) return error.status;
    if (typeof error === "object" && error !== null && hasInitStatus(error)) {
      return error.init.status;
    }
    throw error;
  }
  throw new Error("expected the loader to throw");
}

describe("GET /api/notification-feed-token", () => {
  beforeEach(() => {
    port = fakeNotifications();
  });

  it("answers 401 to a signed-out request", async () => {
    expect(await thrownStatus(callAs(null))).toBe(401);
  });

  it("answers 404 when the person has no Notification Feed", async () => {
    expect(await thrownStatus(callAs(7))).toBe(404);
  });

  it("returns a fresh user token for the signed-in person", async () => {
    port.feedCredentials = async (userId) => ({
      userId: String(userId),
      userToken: `token-for-${userId}`,
      publicKey: "pk_test",
      feedChannelId: "channel-1",
    });

    const response = await callAs(7);

    expect(response).toEqual({ userId: "7", userToken: "token-for-7" });
  });
});
