const { HttpError, route } = require("../lib/livekit.cjs");
const { getDoc, pushFeedItem, pushToMembers, setFields } = require("../lib/push.cjs");

// Called by the app right after it posts something members should hear about (meeting live, new announcement,
// new recording, approved testimony, admin message) or a personal notification. Sends the phone push.
// Body: { feedId } or { notificationId }. The caller must be the person who created that item.
exports.handler = route(async ({ uid, me, body }) => {
  try {
    if (typeof body.feedId === "string" && /^[\w-]{5,}$/.test(body.feedId)) {
      const f = await getDoc(`feed/${body.feedId}`);
      if (!f) throw new HttpError(404, "functions/not-found", "Feed item not found.");
      if (f.createdBy !== uid) throw new HttpError(403, "functions/permission-denied", "Only the author can send this alert.");
      return await pushFeedItem(body.feedId, f);
    }
    if (typeof body.notificationId === "string" && /^[\w-]{5,}$/.test(body.notificationId)) {
      if (me.role !== "admin") throw new HttpError(403, "functions/permission-denied", "Admins only.");
      const n = await getDoc(`notifications/${body.notificationId}`);
      if (!n || n.pushedAt) return { skipped: true };
      await setFields(`notifications/${body.notificationId}`, { pushedAt: new Date() });
      return await pushToMembers({ to: [n.userId], type: "personal", title: n.title, body: n.body, link: n.link, tag: body.notificationId });
    }
    throw new HttpError(400, "functions/invalid-argument", "feedId or notificationId is required.");
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e.code === "push/not-configured") throw new HttpError(503, "functions/unavailable", e.message);
    throw e;
  }
});
