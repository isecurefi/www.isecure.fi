import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { JWT } from "google-auth-library";
import {
  ANALYTICS_HOSTNAME as analyticsHostname,
  ANALYTICS_HOSTNAME_FILTER as hostnameFilter,
  queryAnalyticsBreakdowns,
} from "./growth-analytics.mjs";

import {
  buildComparisonWindows,
  buildFollowUpActions,
  buildSearchQuery,
  ANALYTICS_METHOD_BOUNDARIES,
  findSearchOpportunities,
  renderGrowthMarkdown,
} from "./growth-metrics.mjs";

const keyFile =
  process.env.GSC_KEY_FILE || process.env.GOOGLE_APPLICATION_CREDENTIALS;
const siteUrl = process.env.GSC_SITE_URL || "sc-domain:isecure.fi";
const ga4PropertyId = process.env.GA4_PROPERTY_ID;
const days = Number(process.argv[2]) || 28;
const window = buildComparisonWindows(new Date(), days);

if (!keyFile) {
  throw new Error(
    "Set GSC_KEY_FILE (or GOOGLE_APPLICATION_CREDENTIALS). See .env.example.",
  );
}
if (ga4PropertyId && !/^\d+$/u.test(ga4PropertyId)) {
  throw new Error("GA4_PROPERTY_ID must be the numeric GA4 property ID");
}

const key = JSON.parse(readFileSync(keyFile, "utf8"));
const client = new JWT({
  email: key.client_email,
  key: key.private_key,
  scopes: [
    "https://www.googleapis.com/auth/webmasters.readonly",
    "https://www.googleapis.com/auth/analytics.readonly",
  ],
});

async function querySearchConsole(
  dateRange,
  dimensions = [],
  segment = "domain",
) {
  const url = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
  const response = await client.request({
    url,
    method: "POST",
    data: buildSearchQuery(dateRange, dimensions, segment),
  });
  const rows = response.data.rows ?? [];
  if (dimensions.length > 0 && rows.length === 25_000) {
    console.warn(
      `WARNING: Search Console ${dimensions.join("+")} results reached the 25,000-row cap`,
    );
  }
  return { rows, aggregationType: response.data.responseAggregationType };
}

function searchSummary({ rows, aggregationType }) {
  const row = rows[0] ?? {};
  return {
    aggregationType,
    clicks: Number(row.clicks ?? 0),
    impressions: Number(row.impressions ?? 0),
    ctr: Number(row.ctr ?? 0),
    position: Number(row.position ?? 0),
  };
}

function gaMetric(row, index) {
  return Number(row?.metricValues?.[index]?.value ?? 0);
}

async function queryAnalytics(dateRange) {
  if (!ga4PropertyId) {
    return {
      status: "unconfigured",
      reason: "GA4_PROPERTY_ID is not set",
    };
  }

  const url = `https://analyticsdata.googleapis.com/v1beta/properties/${ga4PropertyId}:runReport`;
  const [summaryResponse, eventResponse, breakdowns] = await Promise.all([
    client.request({
      url,
      method: "POST",
      data: {
        dateRanges: [dateRange],
        dimensionFilter: hostnameFilter,
        metrics: [
          { name: "sessions" },
          { name: "screenPageViews" },
          { name: "activeUsers" },
        ],
      },
    }),
    client.request({
      url,
      method: "POST",
      data: {
        dateRanges: [dateRange],
        dimensions: [{ name: "eventName" }],
        metrics: [{ name: "eventCount" }],
        dimensionFilter: {
          andGroup: {
            expressions: [
              hostnameFilter,
              {
                filter: {
                  fieldName: "eventName",
                  inListFilter: {
                    values: ["generate_lead", "select_content"],
                  },
                },
              },
            ],
          },
        },
      },
    }),
    queryAnalyticsBreakdowns(
      async (data) =>
        (await client.request({ url, method: "POST", data })).data,
      dateRange,
    ),
  ]);
  const summary = summaryResponse.data.rows?.[0];
  const events = Object.fromEntries(
    (eventResponse.data.rows ?? []).map((row) => [
      row.dimensionValues?.[0]?.value,
      gaMetric(row, 0),
    ]),
  );
  return {
    status: "available",
    sessions: gaMetric(summary, 0),
    pageViews: gaMetric(summary, 1),
    activeUsers: gaMetric(summary, 2),
    selectContent: events.select_content ?? 0,
    generateLead: events.generate_lead ?? 0,
    breakdowns,
  };
}

function conciseApiError(error) {
  const status = error.response?.status;
  const message = error.response?.data?.error?.message || error.message;
  return status ? `Google API ${status}: ${message}` : message;
}

async function main() {
  const [marketing, sympatia, domain, queries, queryPages] = await Promise.all([
    ...["marketing", "sympatia", "domain"].map(async (segment) => {
      const [current, prior] = await Promise.all([
        querySearchConsole(window.current, [], segment),
        querySearchConsole(window.prior, [], segment),
      ]);
      return { current: searchSummary(current), prior: searchSummary(prior) };
    }),
    querySearchConsole(window.current, ["query"], "marketing"),
    querySearchConsole(window.current, ["query", "page"]),
  ]);

  let currentAnalytics;
  let priorAnalytics;
  try {
    [currentAnalytics, priorAnalytics] = await Promise.all([
      queryAnalytics(window.current),
      queryAnalytics(window.prior),
    ]);
  } catch (error) {
    currentAnalytics = {
      status: "unavailable",
      reason: conciseApiError(error),
    };
    priorAnalytics = currentAnalytics;
  }

  const report = {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    analyticsMethodBoundaries: ANALYTICS_METHOD_BOUNDARIES,
    window,
    search: {
      property: siteUrl,
      marketing,
      sympatia,
      domain,
      opportunities: findSearchOpportunities(queries.rows, queryPages.rows),
    },
    analytics: {
      property: ga4PropertyId ?? null,
      hostname: analyticsHostname,
      status: currentAnalytics.status,
      reason: currentAnalytics.reason,
      current:
        currentAnalytics.status === "available" ? currentAnalytics : undefined,
      prior: priorAnalytics.status === "available" ? priorAnalytics : undefined,
    },
  };
  report.actions = buildFollowUpActions(report);

  const outputDirectory = ".growth-data";
  const reportDate = report.generatedAt.slice(0, 10);
  mkdirSync(outputDirectory, { recursive: true });
  const json = `${JSON.stringify(report, null, 2)}\n`;
  const markdown = renderGrowthMarkdown(report);
  for (const name of [`growth-report-${reportDate}`, "latest"]) {
    writeFileSync(`${outputDirectory}/${name}.json`, json, { mode: 0o600 });
    writeFileSync(`${outputDirectory}/${name}.md`, markdown, { mode: 0o600 });
  }

  console.log(markdown);
  console.log(`Local report written to ${outputDirectory}/latest.{json,md}`);
}

main().catch((error) => {
  console.error(`Growth report failed: ${conciseApiError(error)}`);
  process.exitCode = 1;
});
