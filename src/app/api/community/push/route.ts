import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/response";
import { COMMUNITY_META, guardWrite, readJson, withVisitorCookie } from "@/lib/community/api";
import { pushConfig } from "@/lib/community/push";
import { pushSubscribeSchema, pushUnsubscribeSchema } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

/** Switches on reply notifications for this device. Off unless the server has push keys. */
export async function POST(request: NextRequest) {
  const guard = await guardWrite(request, { scope: "community-push", limit: 30 });
  if (!guard.ok) return guard.response;
  const context = guard.context;
  const { requestId, rate } = context;
  if (!pushConfig()) return jsonError(404, "PUSH_OFF", "Device notifications are not switched on for this site.", { requestId, rate });
  const body = await readJson(request, pushSubscribeSchema, { requestId, rate });
  if (!body.ok) return body.response;
  try {
    await context.accounts.addPushSubscription(context.visitor.hash, {
      endpoint: body.data.endpoint,
      p256dh: body.data.keys.p256dh,
      auth: body.data.keys.auth,
    });
    return withVisitorCookie(jsonOk({ subscribed: true }, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store", status: 201 }), context);
  } catch (error) {
    console.error("community_push_subscribe_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to switch on notifications.", { requestId, rate });
  }
}

/** Switches notifications off for one device. */
export async function DELETE(request: NextRequest) {
  const guard = await guardWrite(request, { scope: "community-push", limit: 30 });
  if (!guard.ok) return guard.response;
  const context = guard.context;
  const { requestId, rate } = context;
  const body = await readJson(request, pushUnsubscribeSchema, { requestId, rate });
  if (!body.ok) return body.response;
  try {
    await context.accounts.removeOwnPushSubscription(context.visitor.hash, body.data.endpoint);
    return jsonOk({ subscribed: false }, { ...COMMUNITY_META }, { requestId, rate, cache: "no-store" });
  } catch (error) {
    console.error("community_push_unsubscribe_error", error);
    return jsonError(500, "INTERNAL_ERROR", "Unable to switch off notifications.", { requestId, rate });
  }
}
