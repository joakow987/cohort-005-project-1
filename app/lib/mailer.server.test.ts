import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  outboxTransport,
  sendEmail,
  sendEmailSafely,
  type MailTransport,
} from "./mailer.server";

describe("sendEmail", () => {
  it("writes the message to the outbox when there is no Postmark token", async () => {
    const directory = mkdtempSync(join(tmpdir(), "outbox-"));

    await sendEmail(
      { to: "liam@example.com", subject: "Hello", body: "Hi Liam" },
      outboxTransport(directory)
    );

    const files = readdirSync(directory);
    expect(files).toHaveLength(1);
    const written = JSON.parse(readFileSync(join(directory, files[0]), "utf8"));
    expect(written).toMatchObject({
      to: "liam@example.com",
      subject: "Hello",
      body: "Hi Liam",
    });
  });
});

describe("sendEmailSafely", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends the email through the transport it is given", async () => {
    const sent: string[] = [];
    const transport: MailTransport = {
      async send(email) {
        sent.push(email.to);
      },
    };

    await sendEmailSafely(
      { to: "liam@example.com", subject: "Hello", body: "Hi Liam" },
      transport
    );

    expect(sent).toEqual(["liam@example.com"]);
  });

  it("logs a failed send and does not throw", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const transport: MailTransport = {
      async send() {
        throw new Error("Postmark is down");
      },
    };

    await expect(
      sendEmailSafely(
        { to: "liam@example.com", subject: "Hello", body: "Hi Liam" },
        transport
      )
    ).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledWith(
      "[email] Could not send email to liam@example.com:",
      "Postmark is down"
    );
  });
});
