import assert from "node:assert/strict";
import test from "node:test";

import {
  buildComparisonWindows,
  buildFollowUpActions,
  buildSearchQuery,
  findSearchOpportunities,
  percentageChange,
  renderGrowthMarkdown,
} from "./growth-metrics.mjs";

test("comparison windows are complete, adjacent, and deterministic", () => {
  assert.deepEqual(
    buildComparisonWindows(new Date("2026-08-20T12:00:00Z"), 28),
    {
      days: 28,
      reportingDelayDays: 3,
      current: { startDate: "2026-07-21", endDate: "2026-08-17" },
      prior: { startDate: "2026-06-23", endDate: "2026-07-20" },
    },
  );
  assert.throws(() => buildComparisonWindows(new Date(), 1), /7 to 366/u);
  assert.throws(
    () => buildComparisonWindows(new Date(), 28, 0),
    /Reporting delay/u,
  );
});

test("percentage changes make a new baseline explicit", () => {
  assert.equal(percentageChange(12, 10), 0.2);
  assert.equal(percentageChange(0, 0), 0);
  assert.equal(percentageChange(1, 0), null);
});

test("search filters keep marketing and operational URL boundaries separate", () => {
  const dates = { startDate: "2026-10-07", endDate: "2026-11-03" };
  function matches(segment, page, dimensions = []) {
    const request = buildSearchQuery(dates, dimensions, segment);
    return request.dimensionFilterGroups[0].filters.every((filter) => {
      const match = new RegExp(filter.expression).test(page);
      return filter.operator === "includingRegex" ? match : !match;
    });
  }
  for (const dimensions of [[], ["query"], ["query", "page"]]) {
    for (const url of [
      "https://www.isecure.fi/",
      "https://www.isecure.fi/en/camt-053/",
      "http://www.isecure.fi/pankkiyhteys/",
    ]) {
      assert.ok(matches("marketing", url, dimensions));
      assert.equal(matches("sympatia", url, dimensions), false);
    }
    for (const url of [
      "https://isecure.fi/registers/sympatia",
      "https://isecure.fi/registers/sympatia?command=EMaksuTilanne",
      "http://isecure.fi/registers/sympatia/",
      "https://isecure.fi/registers/sympatia/index.php?command=EMaksuTilanne",
      "https://www.isecure.fi/registers/sympatia/results/index.html",
    ]) {
      assert.ok(matches("sympatia", url, dimensions));
      assert.equal(matches("marketing", url, dimensions), false);
    }
    for (const url of [
      "https://isecure.fi/registers/sympatia-other/",
      "https://isecure.fi/registers/another-app/",
      "https://www.isecure.fi.example.com/registers/sympatia/",
      "https://other.isecure.fi/registers/sympatia/",
    ]) {
      assert.equal(matches("sympatia", url, dimensions), false);
      assert.equal(matches("marketing", url, dimensions), false);
    }
  }
  const request = buildSearchQuery(dates, ["query"], "marketing");
  assert.equal(request.startDate, dates.startDate);
  assert.equal(request.endDate, dates.endDate);
  assert.equal(request.dataState, "final");
  assert.equal(request.aggregationType, "auto");
  assert.equal(buildSearchQuery(dates).dimensionFilterGroups, undefined);
  assert.throws(
    () => buildSearchQuery(dates, [], "typo"),
    /Unknown search segment/u,
  );
});

test("Sympatia never triggers legacy removal while protected paths still do", () => {
  const row = (url) => ({
    keys: ["query", url],
    impressions: 100,
    position: 3,
    ctr: 0.1,
  });
  const sympatia = row(
    "https://isecure.fi/registers/sympatia/index.php?command=EMaksuTilanne",
  );
  const report = {
    search: { opportunities: findSearchOpportunities([], [sympatia]) },
    analytics: { status: "available" },
  };
  assert.deepEqual(buildFollowUpActions(report), []);
  const protectedPage = row("https://isecure.fi/tiliote/kuvaus.pdf");
  report.search.opportunities = findSearchOpportunities(
    [],
    [sympatia, protectedPage],
  );
  assert.deepEqual(report.search.opportunities.legacyPages, [protectedPage]);
  assert.equal(buildFollowUpActions(report)[0].kind, "legacy-search-result");
});

test("search opportunities apply thresholds and find legacy results", () => {
  const queries = [
    { keys: ["camt 053"], impressions: 80, position: 9, ctr: 0 },
    { keys: ["bank api"], impressions: 60, position: 14, ctr: 0.01 },
    { keys: ["noise"], impressions: 4, position: 9, ctr: 0 },
  ];
  const pairs = [
    {
      keys: ["old statement", "https://isecure.fi/tiliote/kuvaus.pdf"],
      impressions: 40,
      position: 8,
      ctr: 0,
    },
  ];
  const result = findSearchOpportunities(queries, pairs);
  assert.deepEqual(
    result.lowCtr.map((row) => row.keys[0]),
    ["camt 053"],
  );
  assert.deepEqual(
    result.strikingDistance.map((row) => row.keys[0]),
    ["camt 053", "bank api"],
  );
  assert.equal(result.legacyPages.length, 1);
});

test("Markdown states the evidence boundary and missing analytics setup", () => {
  const report = {
    generatedAt: "2026-08-20T00:00:00.000Z",
    window: buildComparisonWindows(new Date("2026-08-20T00:00:00Z"), 28),
    search: {
      marketing: {
        current: { clicks: 2, impressions: 100, ctr: 0.02, position: 8 },
        prior: { clicks: 1, impressions: 80, ctr: 0.0125, position: 9 },
      },
      sympatia: {
        current: { clicks: 50, impressions: 200, ctr: 0.25, position: 3 },
        prior: { clicks: 40, impressions: 160, ctr: 0.25, position: 3 },
      },
      domain: {
        current: { clicks: 51, impressions: 250, ctr: 0.204, position: 5 },
        prior: { clicks: 41, impressions: 220, ctr: 41 / 220, position: 5 },
      },
      opportunities: { lowCtr: [], strikingDistance: [], legacyPages: [] },
    },
    analytics: { status: "unconfigured", reason: "GA4_PROPERTY_ID is not set" },
    actions: [],
  };
  const markdown = renderGrowthMarkdown(report);
  assert.match(markdown, /not approval for a public claim/u);
  assert.match(markdown, /explicit-consent collection starts 2026-08-21/u);
  assert.match(markdown, /automatic collection starts 2026-08-28/u);
  assert.match(
    markdown,
    /first complete day after the 5 September tag repair starts 2026-09-06/u,
  );
  assert.match(markdown, /GA4 hostname: www\.isecure\.fi/u);
  assert.match(markdown, /GA4_PROPERTY_ID is not set/u);
  const marketing = markdown
    .split("## Marketing search discovery")[1]
    .split("## Sympatia")[0];
  assert.match(marketing, /Clicks: 2 \(\+100.0%\)/u);
  assert.doesNotMatch(marketing, /Clicks: 50|Clicks: 51/u);
  assert.match(markdown, /## Sympatia operational search[\s\S]*Clicks: 50/u);
  assert.match(markdown, /## Whole-domain search context[\s\S]*Clicks: 51/u);
  assert.match(markdown, /totals are not additive/u);
});
