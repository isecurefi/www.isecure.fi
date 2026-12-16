import { readFileSync } from "node:fs";
import { JWT } from "google-auth-library";
import { ANALYTICS_HOSTNAME_FILTER } from "./growth-analytics.mjs";

async function report() {
  const property = process.env.GA4_PROPERTY_ID;
  const keyFile =
    process.env.GSC_KEY_FILE || process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!keyFile || !/^\d+$/u.test(property ?? ""))
    throw Error("GA4 configuration missing");
  const key = JSON.parse(readFileSync(keyFile, "utf8"));
  const client = new JWT({
    email: key.client_email,
    key: key.private_key,
    scopes: ["https://www.googleapis.com/auth/analytics.readonly"],
  });
  const events = ["odoo_referral", "odoo_simulator_signup", "sign_up"];
  const sources = ["odoo_apps", "odoo_module"];
  const field = "customEvent:source_surface";
  const filter = (fieldName, values) => ({
    filter: { fieldName, inListFilter: { values, caseSensitive: true } },
  });
  const { data } = await client.request({
    url: `https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`,
    method: "POST",
    data: {
      dateRanges: [{ startDate: "30daysAgo", endDate: "yesterday" }],
      dimensions: [{ name: field }, { name: "eventName" }],
      metrics: [{ name: "eventCount" }],
      dimensionFilter: {
        andGroup: {
          expressions: [
            ANALYTICS_HOSTNAME_FILTER,
            filter(field, sources),
            filter("eventName", events),
          ],
        },
      },
    },
  });
  console.log(
    "Odoo referrals and opted-in registrations over the last 30 complete days",
  );
  if (!data.rows?.length) {
    console.log("No matching rows yet. Recent events may still be processing.");
    return;
  }
  for (const source of sources) {
    const rows = data.rows.filter(
      (row) => row.dimensionValues[0].value === source,
    );
    if (!rows.length) continue;
    console.log(
      source,
      Object.fromEntries(
        events.map((event) => [
          event,
          rows.find((r) => r.dimensionValues[1].value === event)
            ?.metricValues[0].value ?? "no row",
        ]),
      ),
    );
  }
  if (
    data.metadata?.subjectToThresholding ||
    data.metadata?.dataLossFromOtherRow
  )
    console.warn("GA4 may have suppressed or grouped results.");
}
report().catch((error) => {
  console.error(
    "Odoo report failed",
    error.response?.status ?? "",
    error.response?.data?.error?.message || error.message,
  );
  process.exitCode = 1;
});
