import { sendNotification } from "web-push";
import type { CommunityStore } from "@/lib/data/postgres/community";
import type { NoticeDelivery } from "@/lib/community/types";
import { CommunityAccountStore } from "@/lib/data/postgres/community-accounts";

export interface PushConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

/**
 * Device notifications need a VAPID key pair. Generate one with `npx web-push generate-vapid-keys`, then set
 * COMMUNITY_PUSH_PUBLIC_KEY, COMMUNITY_PUSH_PRIVATE_KEY and COMMUNITY_PUSH_SUBJECT (a mailto: or https address).
 * Without all three, the feature is simply off.
 */
export function pushConfig(env: Record<string, string | undefined> = process.env): PushConfig | null {
  const publicKey = env.COMMUNITY_PUSH_PUBLIC_KEY?.trim();
  const privateKey = env.COMMUNITY_PUSH_PRIVATE_KEY?.trim();
  const subject = env.COMMUNITY_PUSH_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  if (!/^(mailto:|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}

type Sender = typeof sendNotification;

/**
 * Sends each delivery to every device the recipient has switched on. Never throws: a notification is a
 * convenience, and the in-site notice already exists. Subscriptions the push service reports as gone
 * (404/410) are deleted.
 */
export async function deliverPush(
  store: CommunityStore,
  deliveries: NoticeDelivery[],
  options: { env?: Record<string, string | undefined>; sender?: Sender } = {},
): Promise<number> {
  const config = pushConfig(options.env);
  if (!config || deliveries.length === 0) return 0;
  const send: Sender = options.sender ?? sendNotification;
  const accounts = new CommunityAccountStore(store.driver);
  let sent = 0;
  for (const delivery of deliveries) {
    try {
      const subscriptions = await accounts.listPushSubscriptions(delivery.recipientHash);
      for (const subscription of subscriptions) {
        try {
          await send(
            { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
            JSON.stringify({ title: delivery.title, body: delivery.body, url: delivery.url }),
            {
              TTL: 60 * 60 * 24,
              urgency: "normal",
              timeout: 5000,
              vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
            },
          );
          sent += 1;
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await accounts.removePushSubscription(subscription.endpoint);
          else await accounts.markPushFailed(subscription.endpoint);
        }
      }
    } catch (error) {
      console.error("community_push_failed", error instanceof Error ? error.message : "unknown");
    }
  }
  return sent;
}
