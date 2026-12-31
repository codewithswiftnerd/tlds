const { query, setFields, pushToMembers, pushFeedItem } = require("../lib/push.cjs");

// Runs every 5 minutes (see netlify.toml). Free on Netlify.
//  1. "Starting in 15 minutes" reminders for scheduled meetings.
//  2. Sends any alert the app could not send itself (phone went offline, scheduled announcements whose time came).
// "Royal Feast: The Power of Grace", or just one of the two.
const label = (m) => {
  const p = (m.program || "").trim(), t = (m.title || "").trim();
  return p && t && t.toLowerCase() !== p.toLowerCase() ? `${p}: ${t}` : t || p || "Meeting";
};

exports.handler = async () => {
  const out = { reminders: 0, catchUp: 0 };
  try {
    const now = Date.now();
    const meetings = await query({
      from: [{ collectionId: "meetings" }],
      where: { fieldFilter: { field: { fieldPath: "status" }, op: "EQUAL", value: { stringValue: "scheduled" } } },
    });
    for (const m of meetings) {
      const at = m.scheduledFor ? Date.parse(m.scheduledFor) : 0;
      const mins = Math.round((at - now) / 60000);
      if (!at || m.reminderSent === true || mins < 0 || mins > 16) continue;
      await setFields(`meetings/${m.id}`, { reminderSent: true });
      await pushToMembers({
        type: "meetings",
        title: `Starting ${mins <= 1 ? "now" : `in ${mins} minutes`}: ${label(m)}`,
        body: m.hostName ? `Hosted by ${m.hostName}. Tap to join.` : "Tap to join.",
        link: `/meetings/${m.id}`, tag: `meeting-${m.id}`,
      });
      out.reminders += 1;
    }

    const recent = await query({
      from: [{ collectionId: "feed" }],
      where: { fieldFilter: { field: { fieldPath: "visibleAt" }, op: "GREATER_THAN_OR_EQUAL", value: { timestampValue: new Date(now - 3 * 3600_000).toISOString() } } },
      limit: 50,
    });
    for (const f of recent) {
      const visible = Date.parse(f.visibleAt || 0), created = Date.parse(f.createdAt || f.visibleAt || 0);
      if (f.pushedAt || visible > now || now - created < 2 * 60_000) continue; // the app sends fresh items itself
      await pushFeedItem(f.id, f);
      out.catchUp += 1;
    }
  } catch (e) {
    console.error("meetingReminders failed:", e.message);
    return { statusCode: 500, body: e.message };
  }
  console.log("meetingReminders", JSON.stringify(out));
  return { statusCode: 200, body: JSON.stringify(out) };
};
