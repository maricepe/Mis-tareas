/**
 * Puente de "Mis tareas" para UNA cuenta de Google.
 * Lee el correo de esta cuenta y (en la cuenta principal) crea los avisos en Google Calendar.
 * Se instala igual en cada cuenta. Ver LEEME.md.
 */
var TZ = "America/Bogota";

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents || "{}");
    var a = req.a, args = req.args || {};
    var out;
    if (a === "mail.search") out = mailSearch(args);
    else if (a === "cal.create_event") out = calCreate(args);
    else if (a === "cal.update_event") out = calUpdate(args);
    else if (a === "cal.delete_event") out = calDelete(args);
    else if (a === "ping") out = { account: Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail() };
    else throw new Error("Acción desconocida");
    return json({ payload: out });
  } catch (err) {
    return json({ error: String(err && err.message || err), code: "tool_error" });
  }
}
function doGet() { return json({ ok: true, app: "Mis tareas · puente" }); }
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------- correo ---------- */
function mailSearch(args) {
  var q = args.query || "in:inbox newer_than:3d";
  var n = Math.min(+args.pageSize || 30, 50);
  var threads = GmailApp.search(q, 0, n);
  var me = Session.getEffectiveUser().getEmail();
  return {
    account: me,
    threads: threads.map(function (t) {
      var m = t.getMessages()[0];
      return {
        id: t.getId(),
        date: t.getLastMessageDate().getTime(),
        viewUrl: "https://mail.google.com/mail/u/?authuser=" + encodeURIComponent(me) + "#all/" + t.getId(),
        messages: [{
          sender: m.getFrom(),
          subject: t.getFirstMessageSubject(),
          snippet: (m.getPlainBody() || "").replace(/\s+/g, " ").slice(0, 180),
          toRecipients: split(m.getTo()).concat(split(m.getHeader("Delivered-To"))),
          ccRecipients: split(m.getCc())
        }]
      };
    })
  };
}
function split(s) { return String(s || "").split(",").map(function (x) { return x.trim(); }).filter(String); }

/* ---------- calendar (necesita el servicio avanzado "Google Calendar API") ---------- */
function calCreate(o) {
  var ev = {
    summary: o.summary, description: o.description || "",
    start: { dateTime: o.startTime, timeZone: TZ },
    end: { dateTime: o.endTime, timeZone: TZ },
    transparency: o.availability === "AVAILABILITY_BUSY" ? "opaque" : "transparent"
  };
  if (o.colorId) ev.colorId = String(o.colorId);
  if (o.recurrenceData) ev.recurrence = o.recurrenceData;
  if (o.overrideReminders) ev.reminders = { useDefault: false, overrides: o.overrideReminders };
  var r = Calendar.Events.insert(ev, "primary");
  return { id: r.id };
}
function calUpdate(o) {
  var p = {};
  if (o.summary != null) p.summary = o.summary;
  if (o.description != null) p.description = o.description;
  if (o.startTime) p.start = { dateTime: o.startTime, timeZone: TZ };
  if (o.endTime) p.end = { dateTime: o.endTime, timeZone: TZ };
  if (o.overrideReminders) p.reminders = { useDefault: false, overrides: o.overrideReminders };
  var r = Calendar.Events.patch(p, "primary", o.eventId);
  return { id: r.id };
}
function calDelete(o) {
  try { Calendar.Events.remove("primary", o.eventId); }
  catch (e) { if (!/404|410|deleted|Not Found/i.test(String(e))) throw e; }
  return { ok: true };
}

/** Ejecuta esto una vez desde el editor para dar los permisos. */
function autorizar() {
  GmailApp.getInboxUnreadCount();
  Calendar.CalendarList.list({ maxResults: 1 });
  Logger.log("Listo. Ahora: Implementar > Nueva implementación > Aplicación web.");
}
