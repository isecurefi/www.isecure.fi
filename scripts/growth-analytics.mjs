export const ANALYTICS_HOSTNAME = "www.isecure.fi";
export const ANALYTICS_HOSTNAME_FILTER = {
  filter: {
    fieldName: "hostName",
    stringFilter: { matchType: "EXACT", value: ANALYTICS_HOSTNAME },
  },
};

// Registered late on 6 November; exclude that incomplete day from breakdowns.
export const BREAKDOWN_START_DATE = "2026-11-07";
export const ANALYTICS_BREAKDOWNS = [
  {
    key: "sourceSurface",
    title: "Link location",
    parameter: "source_surface",
    event: "select_content",
  },
  {
    key: "formName",
    title: "Contact form",
    parameter: "form_name",
    event: "generate_lead",
  },
  {
    key: "leadType",
    title: "Contact request type",
    parameter: "lead_type",
    event: "generate_lead",
  },
];

export function buildBreakdownQuery(dateRange, definition, offset = 0) {
  const dimension = `customEvent:${definition.parameter}`;
  return {
    dateRanges: [dateRange],
    dimensions: [{ name: dimension }],
    metrics: [{ name: "eventCount" }],
    dimensionFilter: {
      andGroup: {
        expressions: [
          ANALYTICS_HOSTNAME_FILTER,
          {
            filter: {
              fieldName: "eventName",
              stringFilter: { matchType: "EXACT", value: definition.event },
            },
          },
        ],
      },
    },
    orderBys: [
      { metric: { metricName: "eventCount" }, desc: true },
      { dimension: { dimensionName: dimension } },
    ],
    limit: "1000",
    offset: String(offset),
  };
}

// runReport accepts a Data API request body and returns its response data.
// Each breakdown fails independently, without replacing aggregate metrics with zero.
export async function queryAnalyticsBreakdowns(runReport, requestedRange) {
  const entries = await Promise.all(
    ANALYTICS_BREAKDOWNS.map(async (definition) => {
      const base = {
        event: definition.event,
        parameter: definition.parameter,
        firstCompleteDay: BREAKDOWN_START_DATE,
      };
      if (requestedRange.endDate < BREAKDOWN_START_DATE) {
        return [definition.key, { ...base, status: "historical-unavailable" }];
      }
      const dateRange = {
        startDate:
          requestedRange.startDate < BREAKDOWN_START_DATE
            ? BREAKDOWN_START_DATE
            : requestedRange.startDate,
        endDate: requestedRange.endDate,
      };
      const coverage =
        dateRange.startDate === requestedRange.startDate ? "full" : "partial";
      try {
        const rows = [];
        let rowCount;
        let subjectToThresholding = false;
        let dataLossFromOtherRow = false;
        do {
          const data = await runReport(
            buildBreakdownQuery(dateRange, definition, rows.length),
          );
          const page = data.rows ?? [];
          rowCount = Number(data.rowCount ?? page.length);
          subjectToThresholding ||= Boolean(
            data.metadata?.subjectToThresholding,
          );
          dataLossFromOtherRow ||= Boolean(data.metadata?.dataLossFromOtherRow);
          if (page.length === 0 && rows.length < rowCount)
            throw new Error("Incomplete GA4 breakdown response");
          rows.push(
            ...page.map((row) => ({
              value: row.dimensionValues?.[0]?.value || "(not set)",
              eventCount: Number(row.metricValues?.[0]?.value ?? 0),
            })),
          );
        } while (rows.length < rowCount);
        return [
          definition.key,
          {
            ...base,
            status: "available",
            coverage,
            dateRange,
            rows,
            subjectToThresholding,
            dataLossFromOtherRow,
          },
        ];
      } catch (error) {
        return [
          definition.key,
          {
            ...base,
            status: "unavailable",
            coverage,
            dateRange,
            reason: error.response?.data?.error?.message || error.message,
          },
        ];
      }
    }),
  );
  return Object.fromEntries(entries);
}
