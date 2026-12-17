# Vendor comparison for notifications

Research for issue #6 (joakow987/cohort-005-project-1). Retrieved 2026-12-17.

This file records facts only. It does not recommend a vendor; that decision belongs to a later ticket.

## Method and caveats

- Sources are vendor docs and pricing pages. Most pricing pages were read through a summarizing fetch rather than as raw HTML, so figures should be re-checked on the live page before a decision.
- Knock pricing was fetched twice and the figures matched.
- Several planned vendor doc URLs returned HTTP 404. Where a fact below depends on a search-result summary rather than a page read directly, it is marked "(via search summary)".
- Items marked **unverified** could not be confirmed from a primary source in this pass.

## Comparison table

| Criterion | Knock | Novu | Courier | MagicBell |
|---|---|---|---|---|
| **Hosted** | Yes. Feed is served by Knock's in-app API with websocket support, "no infrastructure setup required." ([in-app overview](https://docs.knock.app/in-app-ui/overview)) | Inbox "securely connects to Novu's services" and Novu handles delivery, unread counts and preferences. Not described in words as "hosted." ([Inbox component](https://docs.novu.co/platform/inbox/react/components/inbox)) | Inbox connects to Courier's service. The page does not use the word "hosted" but says Courier authenticates via a JWT minted by your backend. ([React SDK](https://www.courier.com/docs/platform/inbox/web/react-sdk)) | Described as delivering in real time over a "persistent connection." Not described as "hosted." ([In-App channel](https://www.magicbell.com/docs/channels/in_app)) |
| **In-app feed and notifications** | Yes. Feed channel returns a per-user list; Guides render single messages on page visit. Prebuilt React components (`NotificationFeedPopover`, `NotificationFeed`, `NotificationIconButton`) and a headless hooks option. Feeds are open to anyone with the feed ID by default; enhanced security mode plus signed `userToken` is recommended for production. ([in-app overview](https://docs.knock.app/in-app-ui/overview), [React feed](https://docs.knock.app/in-app-ui/react/feed), via search summary for component names) | Yes. Prebuilt `<Inbox />` React component with bell, notifications and preferences sub-components; headless hooks available. Requires a backend token route. React Native has no prebuilt Inbox. ([Inbox component](https://docs.novu.co/platform/inbox/react/components/inbox)) | Yes. `CourierInbox` and `CourierInboxPopupMenu` components, `CourierToast`, `CourierPreferences`, and a `useCourier()` hook. Real-time requires `inbox.listenForUpdates()` after sign-in. ([React SDK](https://www.courier.com/docs/platform/inbox/web/react-sdk)) | Yes. `Inbox`, `FloatingInbox`, `ContextProvider`, pagination, read/unread state, customizable item rendering. ([React components](https://magicbell.com/docs/libraries/react), via search summary) |
| **Email** | Yes, listed as an out-of-app channel alongside push, SMS and chat. ([in-app overview](https://docs.knock.app/in-app-ui/overview)). Pricing page names email via SendGrid as an example. ([pricing](https://knock.app/pricing)). SMS not listed on the pricing page: **unverified** whether SMS is included on any plan. | Yes. Email is a supported channel; email provider integrations are documented separately. Whether email is included on the free tier is **unverified** (the integrations page says nothing about it). ([integrations](https://docs.novu.co/platform/concepts/integrations), [pricing](https://novu.co/pricing)) | Yes. Email providers documented include SendGrid, Mailgun and Postmark; 13 email providers are listed in the docs. ([email providers](https://docs.courier.com/docs/email-integrations), via search summary) | Yes. Email is its own channel; integrations listed for Amazon SES, Mailgun, Ping Email, SMTP and SendGrid. ([In-App channel](https://www.magicbell.com/docs/channels/in_app), via search summary for provider list) |
| **Usable free or developer tier** | Yes. Free plan: $0/month. ([pricing](https://knock.app/pricing)) | Yes. Free plan: $0/month. ([pricing](https://novu.co/pricing)) | Yes. Developer plan: free. ([pricing](https://www.courier.com/pricing)) | Yes. Builder plan: $0/month. ([pricing](https://www.magicbell.com/pricing)) |
| **Fits a React Router app** | **Unverified.** Knock's React SDK is web React, with drop-in components. No React Router-specific guidance was found. Knock's React docs state that the components are for React for web only. ([in-app overview](https://docs.knock.app/in-app-ui/overview), via search summary) | Plausible, not confirmed. `@novu/react` requires React 18 or 19. Needs a backend route that mints a subscriber token. No React Router-specific guidance found. ([Inbox component](https://docs.novu.co/platform/inbox/react/components/inbox)) | Plausible, not confirmed. Requires React 18+ (`@trycourier/courier-react`), with a React 17 package. Backend mints a JWT. Next.js is client-render only, so the component needs a client boundary. No React Router-specific guidance found. ([React SDK](https://www.courier.com/docs/platform/inbox/web/react-sdk), [add inbox to React](https://www.courier.com/docs/guides/add-an-inbox-to-react), via search summary) | Plausible, not confirmed. Uses `ContextProvider` wrapped around the app. No React Router-specific guidance found. ([React components](https://magicbell.com/docs/libraries/react), via search summary) |

## Free-tier limits and next-tier price

Prices are US dollars per month as shown on each vendor's pricing page at retrieval time.

| Vendor | Free tier limits | Next tier | Next-tier price | Overage |
|---|---|---|---|---|
| **Knock** | 10,000 messages sent; 500 guide recipients; 500 agent credits; 30-day log retention; unlimited seats, channels, workflows, feeds ([pricing](https://knock.app/pricing)) | Starter | $250/month, includes 50,000 messages, 2,500 guide recipients and 2,000 agent credits ([pricing](https://knock.app/pricing)) | $0.005 per message over 50,000; $0.05 per guide recipient over 2,500; $0.01 per agent credit over 2,000. Billed in arrears. Bounced or failed messages are not billed. ([pricing](https://knock.app/pricing)) |
| **Novu** | 10,000 workflow runs/month; 5 workflows; 2 environments; 3 team members; 24-hour activity feed ([pricing](https://novu.co/pricing)) | Pro | $30/month, 30,000 workflow runs, 20 workflows, 3 team members ([pricing](https://novu.co/pricing)) | $1.20 per 1,000 extra runs on Pro and Team ([pricing](https://novu.co/pricing)) |
| **Courier** | 10,000 sends/month, Developer plan ([pricing](https://www.courier.com/pricing)) | Business | No monthly fee listed; billed per send at $0.005, no included sends ([pricing](https://www.courier.com/pricing)) | $0.005 per send, including the first 10,000 ([pricing](https://www.courier.com/pricing)) |
| **MagicBell** | 1,000 deliveries/month; 1 project; unlimited team members and users; all integrations ([pricing](https://www.magicbell.com/pricing)) | Startup | $249/month, 50,000 deliveries, 5 projects ([pricing](https://www.magicbell.com/pricing)) | $0.0025 per extra delivery on Startup. Rate for Builder overage **unverified**. ([pricing](https://www.magicbell.com/pricing)) |

Notes on the table:

- Knock's free tier is a message-count plan. Its Starter tier is the next step up. Guide recipients and agent credits have their own limits.
- Novu's and MagicBell's free tiers are counted in workflow runs and deliveries respectively. Those units are not directly comparable to Knock's messages or Courier's sends.
- Courier's "Business" tier has no included sends, so the free tier is the only tier with a fixed included allowance.

## Sources

Primary vendor pages (retrieved 2026-12-17):

- Knock pricing: https://knock.app/pricing
- Knock in-app overview: https://docs.knock.app/in-app-ui/overview
- Knock React feed: https://docs.knock.app/in-app-ui/react/feed
- Novu pricing: https://novu.co/pricing
- Novu integrations: https://docs.novu.co/platform/concepts/integrations
- Novu Inbox component: https://docs.novu.co/platform/inbox/react/components/inbox
- Courier pricing: https://www.courier.com/pricing
- Courier React SDK: https://www.courier.com/docs/platform/inbox/web/react-sdk
- Courier add an inbox to React: https://www.courier.com/docs/guides/add-an-inbox-to-react
- Courier email providers: https://docs.courier.com/docs/email-integrations
- MagicBell pricing: https://www.magicbell.com/pricing
- MagicBell In-App channel: https://www.magicbell.com/docs/channels/in_app
- MagicBell React components: https://magicbell.com/docs/libraries/react

Pages that returned HTTP 404 and were not used: `docs.knock.app/concepts/feed`, `docs.knock.app/channels/email/overview`, `courier.com/docs/external-api/inbox`, `magicbell.com/docs/inbox`, `courier.com/docs/providers/email`.

## Unverified

- Knock SMS availability on any plan.
- Novu email availability on the free tier.
- MagicBell overage rate on the Builder (free) tier.
- Whether any of the four vendors has a documented React Router integration.
- Whether any vendor's in-app feed is "hosted" in the strict sense used by the ticket. Knock and Courier describe managed APIs; Novu and MagicBell describe managed services without using that term.
