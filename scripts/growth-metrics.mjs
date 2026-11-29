import {
  ANALYTICS_BREAKDOWNS,
  BREAKDOWN_START_DATE,
} from "./growth-analytics.mjs";

const EXPECTED_CTR = [
  0, 0.28, 0.15, 0.1, 0.07, 0.05, 0.04, 0.03, 0.025, 0.02, 0.018,
];
const SYMPATIA_URL =
  "^https?://(www[.])?isecure[.]fi/registers/sympatia([/?#]|$)";

export function buildSearchQuery(
  dateRange,
  dimensions = [],
  segment = "domain",
) {
  const filters = [];
  if (segment === "marketing") {
    filters.push(
      {
        dimension: "page",
        operator: "includingRegex",
        expression: "^https?://www[.]isecure[.]fi/",
      },
      {
        dimension: "page",
        operator: "excludingRegex",
        expression: SYMPATIA_URL,
      },
    );
  } else if (segment === "sympatia") {
    filters.push({
      dimension: "page",
      operator: "includingRegex",
      expression: SYMPATIA_URL,
    });
  } else if (segment !== "domain") {
    throw new Error(`Unknown search segment: ${segment}`);
  }
  return {
    ...dateRange,
    dimensions,
    rowLimit: dimensions.length === 0 ? 1 : 25_000,
    dataState: "final",
    type: "web",
    aggregationType: "auto",
    ...(filters.length > 0
      ? { dimensionFilterGroups: [{ groupType: "and", filters }] }
      : {}),
  };
}

export const ANALYTICS_METHOD_BOUNDARIES = [
  { date: "2026-08-21", method: "explicit-consent collection" },
  { date: "2026-08-28", method: "automatic collection" },
  {
    date: "2026-09-06",
    method: "first complete day after the 5 September tag repair",
  },
];

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function shiftDate(date, days) {
  const shifted = new Date(date);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted;
}

export function buildComparisonWindows(
  today = new Date(),
  days = 28,
  reportingDelayDays = 3,
) {
  if (!Number.isInteger(days) || days < 7 || days > 366) {
    throw new Error("Growth report days must be an integer from 7 to 366");
  }
  if (
    !Number.isInteger(reportingDelayDays) ||
    reportingDelayDays < 1 ||
    reportingDelayDays > 14
  ) {
    throw new Error("Reporting delay must be an integer from 1 to 14 days");
  }
  const end = shiftDate(today, -reportingDelayDays);
  const currentStart = shiftDate(end, -(days - 1));
  const priorEnd = shiftDate(currentStart, -1);
  const priorStart = shiftDate(priorEnd, -(days - 1));
  return {
    days,
    reportingDelayDays,
    current: { startDate: isoDate(currentStart), endDate: isoDate(end) },
    prior: { startDate: isoDate(priorStart), endDate: isoDate(priorEnd) },
  };
}

export function percentageChange(current, prior) {
  if (prior === 0) return current === 0 ? 0 : null;
  return (current - prior) / prior;
}

function expectedCtr(position) {
  return EXPECTED_CTR[Math.round(position)] ?? 0.015;
}

export function findSearchOpportunities(
  queries,
  queryPages,
  { minImpressions = 30 } = {},
) {
  const relevant = queries.filter((row) => row.impressions >= minImpressions);
  const strikingDistance = relevant
    .filter((row) => row.position >= 8 && row.position <= 20)
    .sort((left, right) => right.impressions - left.impressions)
    .slice(0, 25);
  const lowCtr = relevant
    .filter(
      (row) => row.position <= 10 && row.ctr < 0.5 * expectedCtr(row.position),
    )
    .sort((left, right) => right.impressions - left.impressions)
    .slice(0, 25);

  const legacyPages = queryPages
    .filter((row) => {
      const page = row.keys[1];
      if (!page) return false;
      // Sympatia is an operational application, not a retired marketing route.
      if (new RegExp(SYMPATIA_URL).test(page)) return false;
      const url = new URL(page);
      return (
        url.hostname !== "www.isecure.fi" ||
        ["/tiliote/", "/tilivuosi2011/", "/ws-kanava.php"].some((path) =>
          url.pathname.startsWith(path),
        )
      );
    })
    .filter((row) => row.impressions >= minImpressions)
    .sort((left, right) => right.impressions - left.impressions)
    .slice(0, 25);

  return { strikingDistance, lowCtr, legacyPages };
}

function formatChange(value) {
  if (value === null) return "new baseline";
  const sign = value > 0 ? "+" : "";
  return `${sign}${(value * 100).toFixed(1)}%`;
}

function formatPercent(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function searchSummaryLines({ current, prior }) {
  return [
    `- Clicks: ${current.clicks} (${formatChange(percentageChange(current.clicks, prior.clicks))})`,
    `- Impressions: ${current.impressions} (${formatChange(percentageChange(current.impressions, prior.impressions))})`,
    `- CTR: ${formatPercent(current.ctr)}`,
    `- Average position: ${current.position.toFixed(1)}`,
  ];
}

function safeCell(value) {
  return String(value).replaceAll("|", "\\|").replaceAll("\n", " ");
}

function searchTable(rows) {
  if (rows.length === 0) return "No qualifying rows.";
  return [
    "| Query | Impressions | Position | CTR |",
    "| --- | ---: | ---: | ---: |",
    ...rows.map(
      (row) =>
        `| ${safeCell(row.keys[0])} | ${row.impressions} | ${row.position.toFixed(1)} | ${formatPercent(row.ctr)} |`,
    ),
  ].join("\n");
}

function legacyTable(rows) {
  if (rows.length === 0) return "No qualifying legacy results.";
  return [
    "| Query | Legacy URL | Impressions |",
    "| --- | --- | ---: |",
    ...rows.map(
      (row) =>
        `| ${safeCell(row.keys[0])} | ${safeCell(row.keys[1])} | ${row.impressions} |`,
    ),
  ].join("\n");
}

function breakdownLines(breakdown, label) {
  if (!breakdown)
    return [`**${label}:** Unavailable: breakdown was not collected.`];
  if (breakdown.status === "historical-unavailable") {
    return [
      `**${label}:** Historical breakdown unavailable (first complete day: ${BREAKDOWN_START_DATE}). This does not mean zero events.`,
    ];
  }
  if (breakdown.status !== "available") {
    return [
      `**${label}:** Unavailable: ${safeCell(breakdown.reason)}. Aggregate event totals remain separate.`,
    ];
  }
  const lines = [
    `**${label}:** ${breakdown.dateRange.startDate}–${breakdown.dateRange.endDate}${breakdown.coverage === "partial" ? " — partial window; dates before registration are excluded" : ""}.`,
    "",
  ];
  if (breakdown.subjectToThresholding || breakdown.dataLossFromOtherRow) {
    lines.push(
      "Google flags thresholding or aggregation into (other); these rows may not provide a complete breakdown.",
      "",
    );
  }
  if (breakdown.rows.length === 0) {
    lines.push(
      "No matching event rows returned for these dates. This does not prove zero activity; reporting may still be processing.",
    );
    return lines;
  }
  // Keep unknown values visible even when they fall outside the top ten.
  const unknown = breakdown.rows.filter((row) => row.value === "(not set)");
  const known = breakdown.rows.filter((row) => row.value !== "(not set)");
  lines.push(
    "| Value | Events |",
    "| --- | ---: |",
    ...[...known.slice(0, 10), ...unknown].map(
      (row) => `| ${safeCell(row.value)} | ${row.eventCount} |`,
    ),
  );
  if (known.length > 10)
    lines.push(
      "",
      `Showing 10 of ${known.length} named values; all rows are retained in the JSON report.`,
    );
  if (unknown.length)
    lines.push(
      "",
      "(not set) means the dimension value is unavailable; those events have not been assigned to a form, type, or link location.",
    );
  return lines;
}

export function renderAnalyticsBreakdowns(current, prior) {
  return [
    "",
    "### Event breakdowns",
    "",
    `Dimensions were registered on 2026-11-06; the first complete reporting day is ${BREAKDOWN_START_DATE}. Historical values are not backfilled. Allow 24–48 hours for new values to appear.`,
    "",
    "Counts use the same marketing hostname filter as the totals. Link location counts select_content; form and request type each break down generate_lead, so do not add those two tables together. Submissions are not qualified sales leads. No percentage comparison is made between breakdown windows with different coverage.",
    ...ANALYTICS_BREAKDOWNS.flatMap(({ key, title }) => [
      "",
      `#### ${title}`,
      "",
      ...breakdownLines(current?.[key], "Current"),
      "",
      ...breakdownLines(prior?.[key], "Prior"),
    ]),
  ];
}

export function buildFollowUpActions(report) {
  const actions = [];
  if (report.search.opportunities.legacyPages.length > 0) {
    actions.push({
      kind: "legacy-search-result",
      priority: "high",
      instruction:
        "Review the legacy URLs still receiving search impressions. Preserve protected-data responses, then use redirects or Search Console removal only where the destination and disclosure boundary are verified.",
    });
  }
  if (report.search.opportunities.lowCtr.length > 0) {
    actions.push({
      kind: "low-search-ctr",
      priority: "medium",
      instruction:
        "Review search intent, title, and description for the highest-impression low-CTR queries. Do not change product claims without their normal evidence review.",
    });
  }
  if (report.search.opportunities.strikingDistance.length > 0) {
    actions.push({
      kind: "striking-distance",
      priority: "medium",
      instruction:
        "Check whether the ranking page directly answers the highest-impression page-one/page-two query with cited, current facts and a clear next action.",
    });
  }
  if (report.analytics.status !== "available") {
    actions.push({
      kind: "analytics-configuration",
      priority: "high",
      instruction:
        "Set GA4_PROPERTY_ID and grant the reporting service account Analytics Viewer access before using conversion metrics.",
    });
  }
  return actions;
}

export function renderGrowthMarkdown(report) {
  const search = report.search.marketing;
  const clicksChange = percentageChange(
    search.current.clicks,
    search.prior.clicks,
  );
  const impressionsChange = percentageChange(
    search.current.impressions,
    search.prior.impressions,
  );
  const lines = [
    "# ISECure website growth report",
    "",
    `Generated: ${report.generatedAt}`,
    `Comparison: ${report.window.current.startDate}–${report.window.current.endDate} versus ${report.window.prior.startDate}–${report.window.prior.endDate}`,
    "",
    "This local report is decision input, not approval for a public claim or automatic content change.",
    "",
    ...(report.window.prior.startDate < ANALYTICS_METHOD_BOUNDARIES.at(-1).date
      ? [
          `GA4 method boundaries: ${ANALYTICS_METHOD_BOUNDARIES.map(({ date, method }) => `${method} starts ${date}`).join("; ")}. Do not interpret GA changes until both comparison windows start on or after the latest boundary.`,
          "",
        ]
      : []),
    "## Marketing search discovery",
    "",
    "Scope: www.isecure.fi, excluding /registers/sympatia and its descendants. Queries and SEO opportunities use this same filter.",
    "",
    `- Clicks: ${search.current.clicks} (${formatChange(clicksChange)})`,
    `- Impressions: ${search.current.impressions} (${formatChange(impressionsChange)})`,
    `- CTR: ${formatPercent(search.current.ctr)}`,
    `- Average position: ${search.current.position.toFixed(1)}`,
    "",
    "### Low-CTR queries",
    "",
    searchTable(report.search.opportunities.lowCtr.slice(0, 10)),
    "",
    "### Striking-distance queries",
    "",
    searchTable(report.search.opportunities.strikingDistance.slice(0, 10)),
    "",
    "## Sympatia operational search",
    "",
    "Scope: /registers/sympatia and its descendants on isecure.fi and www.isecure.fi. These results are excluded from marketing metrics and do not trigger legacy-removal actions.",
    "",
    ...searchSummaryLines(report.search.sympatia),
    "",
    "## Whole-domain search context",
    "",
    ...searchSummaryLines(report.search.domain),
    "",
    "Marketing and Sympatia are filtered by page; whole-domain totals are aggregated by property. These totals are not additive. Other apex paths and subdomains appear only in domain context. Compare each segment with its own prior period, not with older unsegmented reports.",
    "",
    "### Legacy search results",
    "",
    legacyTable(report.search.opportunities.legacyPages.slice(0, 10)),
    "",
    "## Journey measurement",
    "",
    `GA4 hostname: ${report.analytics.hostname ?? "www.isecure.fi"}. Historical apex and preview-host traffic is excluded.`,
    "",
  ];

  if (report.analytics.status === "available") {
    const current = report.analytics.current;
    const prior = report.analytics.prior;
    lines.push(
      `- Sessions: ${current.sessions} (${formatChange(percentageChange(current.sessions, prior.sessions))})`,
      `- Page views: ${current.pageViews} (${formatChange(percentageChange(current.pageViews, prior.pageViews))})`,
      `- Product/resource selections: ${current.selectContent} (${formatChange(percentageChange(current.selectContent, prior.selectContent))})`,
      `- Successful contact requests: ${current.generateLead} (${formatChange(percentageChange(current.generateLead, prior.generateLead))})`,
      `- Session-to-contact conversion: ${formatPercent(current.sessions === 0 ? 0 : current.generateLead / current.sessions)}`,
      ...renderAnalyticsBreakdowns(current.breakdowns, prior.breakdowns),
    );
  } else {
    lines.push(`- Unavailable: ${report.analytics.reason}`);
  }

  lines.push("", "## Follow-up", "");
  if (report.actions.length === 0)
    lines.push("No automated finding crossed its review threshold.");
  else {
    for (const action of report.actions) {
      lines.push(`- **${action.priority}:** ${action.instruction}`);
    }
  }
  lines.push(
    "",
    "Before changing the site, compare these signals with buyer interviews, current product evidence, broken-link/accessibility/performance checks, and the previous report. Add an independently verifiable task to bankfiles-platform/TASKS.md for any admitted change.",
    "",
  );
  return lines.join("\n");
}
