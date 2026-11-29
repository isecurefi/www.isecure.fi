import assert from "node:assert/strict";
import test from "node:test";
import { queryAnalyticsBreakdowns } from "./growth-analytics.mjs";
import { renderAnalyticsBreakdowns } from "./growth-metrics.mjs";

const row = (value, count) => ({
  dimensionValues: [{ value }],
  metricValues: [{ value: String(count) }],
});
const dates = { startDate: "2026-11-07", endDate: "2026-12-04" };

test("breakdowns restrict each dimension to its event and marketing hostname", async () => {
  const calls = [];
  const result = await queryAnalyticsBreakdowns(async (request) => {
    calls.push(request);
    return {
      rows: [row("homepage|quickstart\nlinks", 9), row("(not set)", 2)],
      rowCount: 2,
    };
  }, dates);
  assert.equal(calls.length, 3);
  const events = {
    "customEvent:source_surface": "select_content",
    "customEvent:form_name": "generate_lead",
    "customEvent:lead_type": "generate_lead",
  };
  for (const call of calls) {
    assert.deepEqual(call.dateRanges, [dates]);
    assert.deepEqual(call.metrics, [{ name: "eventCount" }]);
    assert.deepEqual(call.dimensionFilter.andGroup.expressions, [
      {
        filter: {
          fieldName: "hostName",
          stringFilter: { matchType: "EXACT", value: "www.isecure.fi" },
        },
      },
      {
        filter: {
          fieldName: "eventName",
          stringFilter: {
            matchType: "EXACT",
            value: events[call.dimensions[0].name],
          },
        },
      },
    ]);
  }
  assert.equal(result.sourceSurface.coverage, "full");
  assert.deepEqual(result.sourceSurface.rows[1], {
    value: "(not set)",
    eventCount: 2,
  });
  const text = renderAnalyticsBreakdowns(result, result).join("\n");
  assert.match(text, /homepage\\\|quickstart links/u);
  assert.match(text, /\| \(not set\) \| 2 \|/u);
  assert.match(text, /do not add those two tables together/u);
});

test("historical gaps are unavailable, and crossing windows query only full days after registration", async () => {
  const historical = await queryAnalyticsBreakdowns(
    () => {
      assert.fail("Historical breakdowns must not be queried or fabricated");
    },
    { startDate: "2026-10-10", endDate: "2026-11-06" },
  );
  for (const value of Object.values(historical)) {
    assert.equal(value.status, "historical-unavailable");
    assert.equal(value.rows, undefined);
  }
  const partial = await queryAnalyticsBreakdowns(
    async (request) => {
      assert.deepEqual(request.dateRanges, [
        { startDate: "2026-11-07", endDate: "2026-11-10" },
      ]);
      return { rows: [row("contact", 1)], rowCount: 1 };
    },
    { startDate: "2026-10-14", endDate: "2026-11-10" },
  );
  assert.equal(partial.formName.coverage, "partial");
  const text = renderAnalyticsBreakdowns(partial, historical).join("\n");
  assert.match(text, /2026-11-07–2026-11-10 — partial window/u);
  assert.match(text, /Historical breakdown unavailable/u);
  assert.match(text, /This does not mean zero events/u);
  assert.doesNotMatch(text, /new baseline|\+100/u);
});

test("missing custom dimensions fail independently; empty data is distinct from errors", async () => {
  const result = await queryAnalyticsBreakdowns(async (request) => {
    if (request.dimensions[0].name === "customEvent:form_name") {
      throw new Error("Custom dimension is not registered");
    }
    return { rowCount: 0 };
  }, dates);
  assert.equal(result.formName.status, "unavailable");
  assert.equal(result.formName.rows, undefined);
  assert.equal(result.sourceSurface.status, "available");
  assert.deepEqual(result.sourceSurface.rows, []);
  assert.equal(result.leadType.status, "available");
  const text = renderAnalyticsBreakdowns(result, result).join("\n");
  assert.match(text, /Unavailable: Custom dimension is not registered/u);
  assert.match(text, /No matching event rows returned/u);
  assert.match(text, /Aggregate event totals remain separate/u);
});

test("pagination retains every row and Google data-quality flags", async () => {
  const offsets = [];
  const result = await queryAnalyticsBreakdowns(async (request) => {
    offsets.push(request.offset);
    return request.offset === "0"
      ? {
          rows: [row("one", 3), row("two", 2)],
          rowCount: 3,
          metadata: { subjectToThresholding: true },
        }
      : {
          rows: [row("", 1)],
          rowCount: 3,
          metadata: { dataLossFromOtherRow: true },
        };
  }, dates);
  assert.equal(offsets.filter((offset) => offset === "2").length, 3);
  assert.deepEqual(
    result.leadType.rows.map((r) => r.eventCount),
    [3, 2, 1],
  );
  assert.equal(result.leadType.rows[2].value, "(not set)");
  assert.equal(result.leadType.subjectToThresholding, true);
  assert.equal(result.leadType.dataLossFromOtherRow, true);
  assert.match(
    renderAnalyticsBreakdowns(result, result).join("\n"),
    /may not provide a complete breakdown/u,
  );
});

test("unexpectedly empty pages cannot silently produce incomplete breakdowns", async () => {
  const result = await queryAnalyticsBreakdowns(
    async () => ({ rowCount: 1 }),
    dates,
  );
  assert.equal(result.sourceSurface.status, "unavailable");
  assert.match(result.sourceSurface.reason, /Incomplete GA4/u);
});

test("Markdown keeps unknown counts visible beyond its named-value display limit", async () => {
  const result = await queryAnalyticsBreakdowns(
    async () => ({
      rows: [
        ...Array.from({ length: 11 }, (_, i) => row(`location-${i}`, 20 - i)),
        row("(not set)", 1),
      ],
      rowCount: 12,
    }),
    dates,
  );
  const text = renderAnalyticsBreakdowns(result, result).join("\n");
  assert.match(text, /Showing 10 of 11 named values/u);
  assert.match(text, /\| \(not set\) \| 1 \|/u);
  assert.equal(result.sourceSurface.rows.length, 12);
});
