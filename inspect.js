// Shows where Gem keeps the start date and office for one hire.
// Prints field NAMES for everything, but VALUES only for date/office/location
// fields, so no salary or comp details are printed.
// Usage: npm run inspect -- <app id>
const { requireConfig } = require("./config");
requireConfig(["gemApiKey"]);
const gem = require("./gem");

const SHOW = /date|start|office|location|city|status|application_id|^id$|created/i;
const HIDE = /salary|comp|amount|equity|bonus|currency|pay|wage|stock|option|rate/i;

function describe(obj, prefix = "") {
  const out = [];
  if (Array.isArray(obj)) {
    obj.slice(0, 5).forEach((v, i) => out.push(...describe(v, `${prefix}[${i}]`)));
    return out;
  }
  if (!obj || typeof obj !== "object") return out;
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") {
      // custom fields are often [{name, value}] lists
      if (v.name && "value" in v && !HIDE.test(v.name) && SHOW.test(v.name)) out.push(`${key}: ${v.name} = ${JSON.stringify(v.value)}`);
      out.push(...describe(v, key));
    } else if (SHOW.test(k) && !HIDE.test(key)) {
      out.push(`${key}: ${JSON.stringify(v)}`);
    } else {
      out.push(`${key}: (hidden)`);
    }
  }
  return out;
}

(async () => {
  const appId = process.argv[2];
  if (!appId) return console.log("Usage: npm run inspect -- <app id from the preview>");

  const nested = await gem.gemGetOptional(`/applications/${appId}/offers/`);
  console.log(`\n=== /applications/${appId}/offers/ → ${Array.isArray(nested) ? nested.length + " offer(s)" : "none / not found"}`);
  if (Array.isArray(nested)) describe(nested).forEach((l) => console.log("  " + l));

  const all = await gem.gemGetOptional("/offers/", { application_id: appId });
  const mine = Array.isArray(all) ? all.filter((o) => o.application_id === appId || o.application?.id === appId) : [];
  console.log(`\n=== /offers/?application_id= → ${Array.isArray(all) ? all.length : 0} returned, ${mine.length} belong to this hire`);
  describe(mine).forEach((l) => console.log("  " + l));
  if (Array.isArray(all) && all[0] && !mine.length) {
    console.log("  Field names on offers (first one):");
    describe(all[0]).forEach((l) => console.log("    " + l));
  }
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
