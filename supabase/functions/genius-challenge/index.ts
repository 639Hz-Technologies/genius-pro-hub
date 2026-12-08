// Genius Challenge API for Pro Hub (deploy with verify_jwt = true).
//
// Called by the Challenge tab with the signed-in user's Supabase session. Actions (POST JSON):
//   load      {timezone}                              -> member state, or {joined:false, canJoin}
//   join      {timezone, lang, business, day, invite} -> starts the 100 days. A new sign-up needs the
//                                                        invite code from the course emails; it is then
//                                                        approved and gets its own business (as admin).
//   save      {date, numbers}                         -> logs today (or yesterday); at least one number
//   targets   {targets}
//   settings  {lang?, reminders?}
//   remind    header x-cron-key                       -> hourly: 6 PM local, nothing logged today ->
//                                                        Klaviyo "Genius Challenge Missed Day"
//
// Klaviyo: set the KLAVIYO_PRIVATE_KEY secret. Without it the scoreboard works; events are skipped.

import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";

const TOTAL = 100;
const REMIND_HOUR = 18;
const MAX_REMIND_MISSED = 14;
const PAGE = "https://geniusprohub.com/challenge";
const KLAVIYO_REVISION = "2025-01-15";

const COUNT_KEYS = [
  "doors_dealer", "doors_fleet", "doors_local", "calls", "messages", "followups",
  "cards", "flyers", "posts", "ad_leads",
  "conversations", "quotes", "bookings", "cars", "reviews", "referrals", "rebooks",
];
const MONEY_KEYS = ["ad_spend", "revenue"];
const TARGET_KEYS = ["doors", "calls", "messages", "followups", "cards", "flyers", "posts", "conversations", "revenue"];
const DEFAULT_TARGETS: Record<string, number> = {
  doors: 10, calls: 20, messages: 10, followups: 5, cards: 25, flyers: 50, posts: 1, conversations: 5, revenue: 500,
};
const HIT_KEYS = ["doors", "calls", "followups"];
const LABELS: Record<string, string> = {
  doors_dealer: "Dealerships Visited", doors_fleet: "Fleets Visited", doors_local: "Local Businesses Visited",
  calls: "Calls", messages: "Messages", followups: "Follow-ups", cards: "Business Cards", flyers: "Flyers",
  posts: "Social Posts", ad_spend: "Ad Spend", ad_leads: "Ad Leads", conversations: "Conversations",
  quotes: "Quotes", bookings: "Jobs Booked", cars: "Cars Completed", revenue: "Revenue", reviews: "Reviews Asked",
  referrals: "Referrals", rebooks: "Rebooks",
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key",
};

type Numbers = Record<string, number>;
type Who = { id: string; email: string; confirmed: boolean };
type Profile = { id: string; display_name: string | null; role: string; approved: boolean; business_id: string | null };
type Participant = {
  user_id: string; business_id: string | null; email: string; first_name: string | null; lang: string;
  timezone: string; start_date: string; targets: Numbers; reminders: boolean; last_reminded_on: string | null;
  completed_at: string | null;
};
type Log = { log_date: string; day_number: number; numbers: Numbers; updated_at: string };

class HttpError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

Deno.serve(async (req) => {
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply({ error: "method" }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply({ error: "bad_json" }, 400);
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  try {
    const cfg = await config(db);
    if (body.action === "remind") {
      if (!cfg.cron_key || !safeEqual(req.headers.get("x-cron-key") ?? "", cfg.cron_key)) {
        return reply({ error: "forbidden" }, 403);
      }
      return reply(await remind(db));
    }

    const who = await whoIsCalling(db, req);
    switch (body.action) {
      case "load": return reply(await load(db, who, body));
      case "join": return reply(await join(db, who, body, cfg.invite_code));
      case "save": return reply(await save(db, who, body));
      case "targets": return reply(await setTargets(db, who, body));
      case "settings": return reply(await setSettings(db, who, body));
    }
    return reply({ error: "action" }, 400);
  } catch (e) {
    if (e instanceof HttpError) return reply({ error: e.code }, e.status);
    console.error(e);
    return reply({ error: "server" }, 500);
  }
});

// ------------------------------------------------------------------ who

async function whoIsCalling(db: SupabaseClient, req: Request): Promise<Who> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "auth");
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user?.email) throw new HttpError(401, "auth");
  return { id: data.user.id, email: data.user.email.toLowerCase(), confirmed: !!data.user.email_confirmed_at };
}

async function profileOf(db: SupabaseClient, id: string): Promise<Profile | null> {
  const { data, error } = await db.from("profiles").select("id, display_name, role, approved, business_id")
    .eq("id", id).maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

const isStaff = (p: Profile | null) =>
  !!p && p.approved && ["user", "admin", "super_admin"].includes(p.role) && !!p.business_id;

// ------------------------------------------------------------------ actions

async function load(db: SupabaseClient, who: Who, body: Record<string, unknown>) {
  const p = await participant(db, who.id);
  if (!p) {
    const prof = await profileOf(db, who.id);
    return {
      joined: false,
      defaults: DEFAULT_TARGETS,
      // staff can join straight away; a new sign-up needs the invite from the course emails
      needsInvite: !isStaff(prof),
      customerAccount: prof?.role === "customer",
      confirmed: who.confirmed,
    };
  }
  const tz = cleanTz(body.timezone);
  if (tz && tz !== p.timezone) {
    await db.from("gc_participants").update({ timezone: tz, updated_at: now() }).eq("user_id", who.id);
    p.timezone = tz;
  }
  return state(db, p);
}

async function join(db: SupabaseClient, who: Who, body: Record<string, unknown>, inviteCode: string) {
  const existing = await participant(db, who.id);
  if (existing) return state(db, existing);

  let prof = await profileOf(db, who.id);
  if (!prof) throw new HttpError(409, "no_profile");
  if (prof.role === "customer") throw new HttpError(403, "customer_account");

  if (!isStaff(prof)) {
    // a new sign-up: needs a confirmed email and the invite code from the course emails
    if (!who.confirmed) throw new HttpError(403, "unconfirmed");
    if (!inviteCode || !safeEqual(String(body.invite ?? "").trim().toUpperCase(), inviteCode.toUpperCase())) {
      throw new HttpError(403, "invite");
    }
    let businessId = prof.business_id;
    if (!businessId) {
      const name = cleanText(body.business, 80) ?? `${prof.display_name || who.email.split("@")[0]}'s Detailing`;
      const slug = `${slugify(name)}-${crypto.randomUUID().slice(0, 6)}`;
      const { data: biz, error: bizErr } = await db.from("businesses").insert({ name, slug }).select("id").single();
      if (bizErr) throw bizErr;
      businessId = biz.id;
    }
    // service role: allowed past the profile guard. Owner of their own new business.
    const { error: upErr } = await db.from("profiles")
      .update({ business_id: businessId, role: "admin", approved: true }).eq("id", who.id);
    if (upErr) throw upErr;
    prof = (await profileOf(db, who.id))!;
  }

  const tz = cleanTz(body.timezone) ?? "America/New_York";
  const today = local(tz).date;
  const day = clampInt(body.day, 1, TOTAL) ?? 1; // coming from email N keeps the scoreboard on day N
  const row = {
    user_id: who.id,
    business_id: prof.business_id,
    email: who.email,
    first_name: cleanText(prof.display_name?.split(" ")[0], 60),
    lang: body.lang === "es" ? "es" : "en",
    timezone: tz,
    start_date: addDays(today, 1 - day),
    targets: DEFAULT_TARGETS,
  };
  const { error } = await db.from("gc_participants").insert(row);
  if (error && error.code !== "23505") throw error;
  const p = (await participant(db, who.id))!;
  const bizName = await businessName(db, p.business_id);
  await klaviyoEvent("Genius Challenge Started", p, { Day: day, Business: bizName, Lang: p.lang, Link: link(p) },
    { "GC Joined": today, "GC Day": day, "GC Business": bizName, "GC Lang": p.lang, "Pro Hub": true },
    `gc-start-${p.user_id}`);
  return state(db, p);
}

async function save(db: SupabaseClient, who: Who, body: Record<string, unknown>) {
  const p = await participant(db, who.id);
  if (!p) throw new HttpError(409, "not_joined");
  const today = local(p.timezone).date;
  const date = String(body.date ?? "");
  if (date !== today && date !== addDays(today, -1)) throw new HttpError(400, "date");
  const day = diffDays(p.start_date, date) + 1;
  if (day < 1 || day > TOTAL) throw new HttpError(400, "out_of_range");
  const numbers = cleanNumbers(body.numbers);
  if (!Object.values(numbers).some((n) => n > 0)) throw new HttpError(400, "empty");

  const { error } = await db.from("gc_logs").upsert({
    user_id: who.id, log_date: date, day_number: day, numbers, updated_at: now(),
  });
  if (error) throw error;

  const out = await state(db, p);
  const s = out.stats;
  const ev: Record<string, unknown> = {
    Day: day, Date: date, Doors: doors(numbers), "Hit Targets": hit(numbers, p.targets), Lang: p.lang,
  };
  for (const k of [...COUNT_KEYS, ...MONEY_KEYS]) ev[LABELS[k]] = numbers[k] ?? 0;
  await klaviyoEvent("Genius Challenge Log", p, ev, {
    "GC Day": date === today ? day : day + 1,
    "GC Last Log": date,
    "GC Days Logged": s.days,
    "GC Streak": s.streak,
    "GC Doors Total": s.doors,
    "GC Dealerships Total": s.totals.doors_dealer ?? 0,
    "GC Calls Total": s.totals.calls ?? 0,
    "GC Conversations Total": s.totals.conversations ?? 0,
    "GC Quotes Total": s.totals.quotes ?? 0,
    "GC Bookings Total": s.totals.bookings ?? 0,
    "GC Revenue Total": Math.round(s.totals.revenue ?? 0),
    "GC Close Rate": s.totals.quotes ? Math.round((100 * (s.totals.bookings ?? 0)) / s.totals.quotes) : 0,
    "GC Target Doors": p.targets.doors ?? 0,
    "GC Target Calls": p.targets.calls ?? 0,
    "GC Target Revenue": p.targets.revenue ?? 0,
  });
  return out;
}

async function setTargets(db: SupabaseClient, who: Who, body: Record<string, unknown>) {
  const p = await participant(db, who.id);
  if (!p) throw new HttpError(409, "not_joined");
  const src = (body.targets ?? {}) as Record<string, unknown>;
  const targets: Numbers = {};
  for (const k of TARGET_KEYS) targets[k] = clampInt(src[k], 0, k === "revenue" ? 1_000_000 : 10_000) ?? DEFAULT_TARGETS[k];
  await db.from("gc_participants").update({ targets, updated_at: now() }).eq("user_id", who.id);
  p.targets = targets;
  return state(db, p);
}

async function setSettings(db: SupabaseClient, who: Who, body: Record<string, unknown>) {
  const p = await participant(db, who.id);
  if (!p) throw new HttpError(409, "not_joined");
  const patch: Record<string, unknown> = { updated_at: now() };
  if (body.lang === "en" || body.lang === "es") patch.lang = body.lang;
  if (typeof body.reminders === "boolean") patch.reminders = body.reminders;
  await db.from("gc_participants").update(patch).eq("user_id", who.id);
  return state(db, { ...p, ...patch } as Participant);
}

async function remind(db: SupabaseClient) {
  const { data: people, error } = await db.from("gc_participants").select("*")
    .is("completed_at", null).eq("reminders", true);
  if (error) throw error;
  let due = 0, sent = 0;
  for (const p of (people ?? []) as Participant[]) {
    const t = local(p.timezone);
    const day = diffDays(p.start_date, t.date) + 1;
    if (day > TOTAL) {
      await db.from("gc_participants").update({ completed_at: now() }).eq("user_id", p.user_id);
      continue;
    }
    if (day < 1 || t.hour !== REMIND_HOUR || p.last_reminded_on === t.date) continue;
    const { data: rows } = await db.from("gc_logs").select("log_date, day_number")
      .eq("user_id", p.user_id).order("log_date", { ascending: false });
    const last = rows ?? [];
    const lastDate: string | null = last[0]?.log_date ?? null;
    if (lastDate === t.date) continue;
    const missed = diffDays(lastDate ?? addDays(p.start_date, -1), t.date);
    if (missed > MAX_REMIND_MISSED) continue;
    const logged = new Set(last.map((r) => r.log_date));
    let streak = 0;
    for (let d = addDays(t.date, -1); logged.has(d); d = addDays(d, -1)) streak++;
    due++;
    const ok = await klaviyoEvent("Genius Challenge Missed Day", p, {
      Day: day,
      "Missed Days": missed,
      "Streak At Risk": streak,
      "Days Logged": last.length,
      "Last Logged Day": last[0]?.day_number ?? 0,
      "Days Left": TOTAL - day,
      Lang: p.lang,
      Link: link(p),
    }, { "GC Day": day, "GC Missed Days": missed }, `gc-miss-${p.user_id}-${t.date}`);
    if (ok) {
      await db.from("gc_participants").update({ last_reminded_on: t.date }).eq("user_id", p.user_id);
      sent++;
    }
  }
  return { checked: people?.length ?? 0, due, sent };
}

// ------------------------------------------------------------------ state

async function state(db: SupabaseClient, p: Participant) {
  const { data, error } = await db.from("gc_logs").select("log_date, day_number, numbers, updated_at")
    .eq("user_id", p.user_id).order("log_date");
  if (error) throw error;
  const logs = (data ?? []) as Log[];
  const t = local(p.timezone);
  const yesterday = addDays(t.date, -1);
  return {
    joined: true,
    today: t.date,
    day: diffDays(p.start_date, t.date) + 1,
    participant: {
      first_name: p.first_name, business: await businessName(db, p.business_id), lang: p.lang,
      timezone: p.timezone, start_date: p.start_date, targets: { ...DEFAULT_TARGETS, ...p.targets },
      reminders: p.reminders,
    },
    logs,
    defaults: DEFAULT_TARGETS,
    stats: stats(logs, t.date),
    // what Pro Hub already knows about today and yesterday (jobs finished, paid invoices, new bookings)
    auto: p.business_id
      ? { [t.date]: await fromProHub(db, p.business_id, p.timezone, t.date),
          [yesterday]: await fromProHub(db, p.business_id, p.timezone, yesterday) }
      : {},
  };
}

async function fromProHub(db: SupabaseClient, businessId: string, tz: string, date: string) {
  const [from, to] = dayBounds(tz, date);
  const [jobs, invoices, appts] = await Promise.all([
    db.from("jobs").select("id", { count: "exact", head: true }).eq("business_id", businessId)
      .eq("status", "completed").gte("finished_at", from).lt("finished_at", to),
    db.from("invoices").select("total").eq("business_id", businessId).eq("status", "paid")
      .gte("updated_at", from).lt("updated_at", to),
    db.from("appointments").select("id", { count: "exact", head: true }).eq("business_id", businessId)
      .neq("status", "cancelled").gte("created_at", from).lt("created_at", to),
  ]);
  const revenue = (invoices.data ?? []).reduce((s: number, r: { total: number | string | null }) => s + Number(r.total ?? 0), 0);
  return { cars: jobs.count ?? 0, revenue: Math.round(revenue * 100) / 100, bookings: appts.count ?? 0 };
}

function stats(logs: Log[], today: string) {
  const totals: Numbers = {};
  const byDate = new Set(logs.map((l) => l.log_date));
  for (const l of logs) for (const [k, v] of Object.entries(l.numbers)) totals[k] = (totals[k] ?? 0) + v;
  let streak = 0;
  let d = byDate.has(today) ? today : addDays(today, -1);
  while (byDate.has(d)) { streak++; d = addDays(d, -1); }
  return { days: logs.length, streak, doors: doors(totals), totals };
}

const doors = (n: Numbers) => (n.doors_dealer ?? 0) + (n.doors_fleet ?? 0) + (n.doors_local ?? 0);
const hit = (n: Numbers, targets: Numbers) =>
  HIT_KEYS.every((k) => !targets[k] || (k === "doors" ? doors(n) : n[k] ?? 0) >= targets[k]);

// ------------------------------------------------------------------ Klaviyo

async function klaviyoEvent(
  metric: string, p: Participant, properties: Record<string, unknown>,
  profileProperties: Record<string, unknown>, uniqueId?: string,
): Promise<boolean> {
  const key = Deno.env.get("KLAVIYO_PRIVATE_KEY");
  if (!key) {
    console.warn(`KLAVIYO_PRIVATE_KEY not set; skipped "${metric}" for ${p.user_id}`);
    return false;
  }
  const profile: Record<string, unknown> = { email: p.email, properties: profileProperties };
  if (p.first_name) profile.first_name = p.first_name;
  const attributes: Record<string, unknown> = {
    properties,
    metric: { data: { type: "metric", attributes: { name: metric } } },
    profile: { data: { type: "profile", attributes: profile } },
  };
  if (uniqueId) attributes.unique_id = uniqueId;
  try {
    const res = await fetch("https://a.klaviyo.com/api/events", {
      method: "POST",
      headers: {
        Authorization: `Klaviyo-API-Key ${key}`,
        revision: KLAVIYO_REVISION,
        "content-type": "application/vnd.api+json",
        accept: "application/vnd.api+json",
      },
      body: JSON.stringify({ data: { type: "event", attributes } }),
    });
    if (!res.ok) console.error(`Klaviyo ${metric} ${res.status}: ${await res.text()}`);
    return res.ok;
  } catch (e) {
    console.error(`Klaviyo ${metric} failed`, e);
    return false;
  }
}

// ------------------------------------------------------------------ helpers

async function config(db: SupabaseClient) {
  const { data, error } = await db.from("gc_config").select("key, value");
  if (error) throw error;
  const out: Record<string, string> = {};
  for (const r of data ?? []) out[r.key] = r.value;
  return { invite_code: out.invite_code ?? "", cron_key: out.cron_key ?? "" };
}

async function participant(db: SupabaseClient, id: string): Promise<Participant | null> {
  const { data, error } = await db.from("gc_participants").select("*").eq("user_id", id).maybeSingle();
  if (error) throw error;
  return data as Participant | null;
}

async function businessName(db: SupabaseClient, id: string | null): Promise<string> {
  if (!id) return "";
  const { data } = await db.from("businesses").select("name").eq("id", id).maybeSingle();
  return data?.name ?? "";
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function cleanNumbers(raw: unknown): Numbers {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Numbers = {};
  for (const k of COUNT_KEYS) {
    const n = clampInt(src[k], 0, 10_000);
    if (n) out[k] = n;
  }
  for (const k of MONEY_KEYS) {
    const n = Number(src[k]);
    if (Number.isFinite(n) && n > 0) out[k] = Math.min(1_000_000, Math.round(n * 100) / 100);
  }
  return out;
}

function clampInt(v: unknown, lo: number, hi: number): number | null {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null;
}

function cleanText(v: unknown, max: number): string | null {
  const s = typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) : "";
  return s || null;
}

function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "detailer";
}

function cleanTz(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 64) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: v });
    return v;
  } catch {
    return null;
  }
}

function local(tz: string, d = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

// UTC start/end of a local calendar day
function dayBounds(tz: string, date: string): [string, string] {
  const offset = (at: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - at;
  };
  const startGuess = Date.parse(date + "T00:00:00Z");
  const start = startGuess - offset(startGuess);
  const endGuess = Date.parse(addDays(date, 1) + "T00:00:00Z");
  const end = endGuess - offset(endGuess);
  return [new Date(start).toISOString(), new Date(end).toISOString()];
}

function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const diffDays = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
const now = () => new Date().toISOString();
const link = (p: Participant) => `${PAGE}?lang=${p.lang}`;
