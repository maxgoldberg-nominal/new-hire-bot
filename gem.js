// Gem ATS API client.
//
// What we learned the hard way building v1 (April 2026):
//  - The ATS API lives at https://api.gem.com/ats/v0 (the plain /v0 API says Forbidden).
//  - It wants Basic auth: the API key as the username and an empty password.
//    Bearer tokens get a bare 400 "Bad Request".
//  - List endpoints need a trailing slash, e.g. /applications/.
//  - Lists come back as a plain JSON array, paged with page + per_page.
//  - Batch candidate lookups don't match the IDs on applications, so we fetch
//    each candidate directly with /candidates/{id}.
//  - Start date lives on the offer; location lives on the job.

const { config } = require("./config");

const PER_PAGE = 100;

async function gemGet(path, params = {}) {
  const url = new URL(config.gemBaseUrl + path);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }
  const auth = Buffer.from(`${config.gemApiKey}:`).toString("base64");
  const res = await fetch(url, {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const err = new Error(`Gem ${res.status} on GET ${url.pathname}: ${body.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

// Like gemGet, but returns null instead of throwing on 404.
async function gemGetOptional(path, params) {
  try {
    return await gemGet(path, params);
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}

async function listHiredApplications(sinceIso) {
  const all = [];
  for (let page = 1; page <= 50; page++) {
    const batch = await gemGet("/applications/", {
      status: "hired",
      last_activity_after: sinceIso,
      per_page: PER_PAGE,
      page,
    });
    const rows = Array.isArray(batch) ? batch : batch?.data || [];
    all.push(...rows);
    if (rows.length < PER_PAGE) break;
  }
  return all.filter((a) => !a.deleted_at);
}

// ---------- field helpers (Gem's field names vary a little by account) ----------

function personName(p) {
  if (!p) return null;
  if (typeof p === "string") return p;
  if (p.name) return p.name;
  const full = [p.first_name, p.last_name].filter(Boolean).join(" ");
  return full || null;
}

function displayName(first, last) {
  first = (first || "").trim();
  last = (last || "").trim();
  if (!first && !last) return "New teammate";
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

function jobLocation(job) {
  if (!job) return null;
  const pick = (x) => (typeof x === "string" ? x : x?.name || x?.location?.name || null);
  if (job.location) {
    const loc = pick(job.location);
    if (loc) return loc;
  }
  for (const key of ["offices", "locations"]) {
    const list = Array.isArray(job[key]) ? job[key].map(pick).filter(Boolean) : [];
    if (list.length) return [...new Set(list)].join(" / ");
  }
  return null;
}

// Recruiter attribution. v1 read only app.recruiter, which can be frozen at
// whoever owned the req when the candidate applied. v2 read only the job's
// hiring team, which breaks when a req has several recruiters. v2.1 combines
// them (see pickRecruiter).
function jobRecruiters(job) {
  const team = job?.hiring_team;
  if (!team) return [];
  if (Array.isArray(team)) return team.filter((m) => /recruiter/i.test(m.role || m.type || ""));
  return team.recruiters || [];
}

function samePerson(a, b) {
  if (!a || !b) return false;
  if (a.id && b.id && a.id === b.id) return true;
  if (a.email && b.email && a.email.toLowerCase() === b.email.toLowerCase()) return true;
  const na = (personName(a) || "").trim().toLowerCase();
  const nb = (personName(b) || "").trim().toLowerCase();
  return !!na && na === nb;
}

// Who to credit for a hire:
//  1. The candidate's own recruiter in Gem, if they're still on the req's
//     hiring team. Handles reqs with several recruiters (e.g. FSO lists Tasha
//     and Henry; Henry ran Bob's process, but v2 always took the first one).
//  2. Otherwise the req's recruiter: the one marked responsible, else the
//     first listed. Handles reqs that changed hands, where the application
//     still points at the old owner (the October Tasha → Alex/Viv issue).
//  3. Otherwise the candidate's recruiter, even if they're not on the req.
function pickRecruiter(app, job) {
  const team = jobRecruiters(job);
  const own = app.recruiter && typeof app.recruiter === "object" ? app.recruiter : null;
  const match = own && team.find((r) => samePerson(r, own));
  if (match) return personName(match);
  if (team.length) return personName(team.find((r) => r.responsible || r.primary) || team[0]);
  return personName(app.recruiter);
}

function offerStartDate(offer) {
  if (!offer) return null;
  return (
    offer.start_date ||
    offer.starts_at ||
    offer.custom_fields?.start_date ||
    offer.keyed_custom_fields?.start_date?.value ||
    null
  );
}

function formatDate(value) {
  if (!value) return null;
  // Dates like "2027-03-08" are calendar dates; don't let time zones shift them.
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : new Date(value);
  if (isNaN(d)) return String(value);
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// ---------- lookups ----------

const jobCache = new Map();
async function getJob(jobId) {
  if (!jobId) return null;
  if (!jobCache.has(jobId)) jobCache.set(jobId, await gemGetOptional(`/jobs/${jobId}`));
  return jobCache.get(jobId);
}

// Application IDs from /applications/ are encoded ("YXBwOj..." = "app:" + 16
// bytes), but offers store the plain UUID. Decode so we can match them.
function appUuid(id) {
  try {
    const b = Buffer.from(String(id).replace(/-/g, "+").replace(/_/g, "/"), "base64");
    if (b.length === 20 && b.subarray(0, 4).toString() === "app:") {
      const h = b.subarray(4).toString("hex");
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    }
  } catch {}
  return null;
}

// /offers/ ignores ?application_id= and returns every offer, 100 per page,
// so we load them all once (cached for a few minutes) and match ourselves.
let offerCache = { at: 0, offers: [] };
async function getAllOffers() {
  if (Date.now() - offerCache.at < 3 * 60 * 1000) return offerCache.offers;
  const offers = [];
  for (let page = 1; page <= 200; page++) {
    const batch = await gemGet("/offers/", { per_page: PER_PAGE, page });
    const rows = Array.isArray(batch) ? batch : batch?.data || [];
    offers.push(...rows);
    if (rows.length < PER_PAGE) break;
  }
  offerCache = { at: Date.now(), offers: offers.filter((o) => !o.deleted_at) };
  return offerCache.offers;
}

function newest(list) {
  const signed = list.filter((o) => /sign|accept/i.test(o.status || ""));
  const pool = signed.length ? signed : list;
  return [...pool].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))[0] || null;
}

async function getOffer(app) {
  const offers = await getAllOffers();
  const ids = new Set([app.id, appUuid(app.id)].filter(Boolean));
  const byApp = offers.filter((o) => ids.has(o.application_id));
  if (byApp.length) return newest(byApp);
  // Fallback: same candidate (e.g. if an offer was made on a linked application).
  return newest(offers.filter((o) => o.candidate_id && o.candidate_id === app.candidate_id));
}

async function safe(label, fn) {
  try {
    return await fn();
  } catch (err) {
    console.warn(`[Gem] Couldn't get ${label}: ${err.message}`);
    return null;
  }
}

// Turns a raw hired application into everything the Slack post needs.
async function buildHire(app) {
  const jobId = app.jobs?.[0]?.id || app.job_id || app.job_post_id;
  const [candidate, job, offer] = await Promise.all([
    safe("candidate", () => gemGet(`/candidates/${app.candidate_id}`)),
    safe("job", () => getJob(jobId)),
    safe("offer", () => getOffer(app)),
  ]);

  // The offer's office is this person's office; the job can list several.
  const offerOffice = offer?.office ? offer.office.name || offer.office.location?.name : null;

  return {
    id: app.id,
    name: displayName(candidate?.first_name, candidate?.last_name),
    role: app.jobs?.[0]?.name || job?.name || job?.title || null,
    location: offerOffice || jobLocation(job) || null,
    recruiter: pickRecruiter(app, job) || null,
    startDate: formatDate(offerStartDate(offer)),
    lastActivityAt: app.last_activity_at || null,
  };
}

module.exports = { listHiredApplications, buildHire, displayName, formatDate, gemGetOptional, getJob };
