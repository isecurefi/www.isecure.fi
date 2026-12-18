import { validateOpenApi } from "./openapi-utils.mjs";

const checks = [
  ...["/", "/en/", "/se/"].flatMap((root) =>
    ["", "pankkiyhteys/"].map((slug) => ({
      name: root + slug + " has both price tiers and a local Odoo link",
      url: "https://www.isecure.fi" + root + slug,
      status: 200,
      contentType: "text/html",
      contains: [
        'data-plan="accounts"',
        'data-plan="licences"',
        'href="' + root + 'odoo/"',
        root === "/en/" ? "€7.90" : "7,90 €",
        root === "/en/" ? "€38" : "38 €",
        root === "/en/" ? "€100" : "100 €",
        root === "/en/" ? "€200" : "200 €",
      ],
      excludes: [
        "data-first",
        "data-year",
        "Lanseerauksen aikana",
        "During the launch",
        "Under lanseringen",
      ],
    })),
  ),

  ...["processing", "bank-simulator"].flatMap((kind) => [
    {
      name: `${kind} API reference is published`,
      url: `https://www.isecure.fi/apis/${kind}/`,
      status: 200,
      contentType: "text/html",
      contains: [
        'data-renderer="scalar"',
        'data-reference-only="true"',
        `https://www.isecure.fi/apis/${kind}/`,
      ],
    },
    {
      name: `${kind} OpenAPI 3.0 is published`,
      url: `https://www.isecure.fi/apis/${kind}/openapi.json`,
      status: 200,
      contentType: "application/json",
      contains: [
        '"openapi":"3.0.3"',
        "https://www.isecure.fi/wsapi_v2/#operation/Register",
        "https://www.isecure.fi/wsapi_v2/#operation/Login",
        '"/session"',
        '"processingSession"',
      ],
    },
  ]),
  {
    name: "HTML API documentation is available",
    url: "https://www.isecure.fi/wsapi_v2/",
    status: 200,
    contentType: "text/html",
    contains: [
      'data-renderer="scalar"',
      'data-reference-only="true"',
      '<meta name="isecure-analytics" content="automatic">',
    ],
  },
  {
    name: "Homepage includes automatic analytics wiring",
    url: "https://www.isecure.fi/",
    status: 200,
    contentType: "text/html",
    contains: [
      '<meta name="isecure-analytics" content="automatic">',
      'data-analytics-item-id="bank-connectivity-quickstart"',
    ],
  },
  {
    name: "Privacy policy explains automatic measurement",
    url: "https://www.isecure.fi/en/privacy/",
    status: 200,
    contentType: "text/html",
    contains: [
      "Google Analytics starts automatically on the site",
      "never send form contents to analytics",
    ],
  },
  {
    name: "OpenAPI document is available",
    validateOpenApi: true,
    url: "https://www.isecure.fi/wsapi_v2.json",
    status: 200,
    contentType: "application/json",
    cacheControl: "public, max-age=0, must-revalidate",
    contains: [
      '"swagger": "2.0"',
      '"operationId": "DeleteAccount"',
      "SessionAccountDescriptor",
    ],
  },
  {
    name: "API service terms are available",
    url: "https://www.isecure.fi/ws-api-terms/",
    status: 200,
    contentType: "text/html",
    contains: "customer- or partner-specific",
  },
  {
    name: "Finnish Bank Simulator soft launch is available",
    url: "https://www.isecure.fi/bank-simulator/",
    status: 200,
    contentType: "text/html",
    contains: [">Pankkisimulaattori</h1>", "Maksullinen tilaus vaaditaan"],
  },
  {
    name: "English Bank Simulator soft launch is available",
    url: "https://www.isecure.fi/en/bank-simulator/",
    status: 200,
    contentType: "text/html",
    contains: [">Bank Simulator</h1>", "Paid subscription required"],
  },
  {
    name: "Swedish Bank Simulator soft launch is available",
    url: "https://www.isecure.fi/se/bank-simulator/",
    status: 200,
    contentType: "text/html",
    contains: [">Banksimulator</h1>", "Betald prenumeration krävs"],
  },
  {
    name: "Sitemap exposes every Bank Simulator locale",
    url: "https://www.isecure.fi/sitemap-0.xml",
    status: 200,
    contentType: "application/xml",
    contains: [
      "https://www.isecure.fi/bank-simulator/",
      "https://www.isecure.fi/en/bank-simulator/",
      "https://www.isecure.fi/se/bank-simulator/",
    ],
  },
  {
    name: "Homepage links to the product catalog and public products",
    url: "https://www.isecure.fi/",
    status: 200,
    contentType: "text/html",
    contains: [
      'href="/products/"',
      'id="products"',
      'href="/bank-simulator/"',
      'href="/processing-api/"',
    ],
  },
  {
    name: "Legacy HTML API documentation redirects to www",
    url: "https://isecure.fi/wsapi_v2/index.html?source=production-check",
    status: 301,
    location: "https://www.isecure.fi:443/wsapi_v2/?source=production-check",
  },
  {
    name: "Legacy OpenAPI document redirects to www",
    url: "https://isecure.fi/wsapi_v2.json?source=production-check",
    status: 301,
    location:
      "https://www.isecure.fi:443/wsapi_v2.json?source=production-check",
  },
  {
    name: "Legacy apex Swagger UI redirects to the API reference",
    url: "https://isecure.fi/ws-api/?source=production-check",
    status: 301,
    location: "https://www.isecure.fi:443/wsapi_v2/?source=production-check",
  },
  {
    name: "Legacy sitemap path redirects to the sitemap index",
    url: "https://www.isecure.fi/sitemap.xml",
    status: 301,
    location: "https://www.isecure.fi/sitemap-index.xml",
  },
  {
    name: "Legacy statement files are blocked",
    url: "https://isecure.fi/tiliote/kuvaus.pdf",
    status: 403,
  },
  {
    name: "Legacy annual statement files are blocked",
    url: "https://isecure.fi/tilivuosi2011/2011-tiliotteet.pdf",
    status: 403,
  },
  {
    name: "camt.053 canonical slash redirect",
    url: "https://www.isecure.fi/camt-053?source=production-check",
    status: 301,
    location: "https://www.isecure.fi/camt-053/?source=production-check",
  },
  {
    name: "ISO 20022 canonical slash redirect",
    url: "https://www.isecure.fi/iso-20022",
    status: 301,
    location: "https://www.isecure.fi/iso-20022/",
  },
  {
    name: "Retired statement page redirects to camt.053",
    url: "https://www.isecure.fi/tiliote/index.html",
    status: 301,
    location: "https://www.isecure.fi/camt-053/",
  },
  {
    name: "Retired banking API page redirects home",
    url: "https://www.isecure.fi/en/banking-api/index.html",
    status: 301,
    location: "https://www.isecure.fi/en/",
  },
  {
    name: "Retired WS API alias redirects home",
    url: "https://www.isecure.fi/en/ws-api/?source=production-check",
    status: 301,
    location: "https://www.isecure.fi/en/?source=production-check",
  },
  {
    name: "Retired WS channel alias redirects to the Web Services page",
    url: "https://www.isecure.fi/ws-channel/index.html",
    status: 301,
    location: "https://www.isecure.fi/web-services/",
  },
  {
    name: "Legacy thank-you page redirects to the current route",
    url: "https://www.isecure.fi/thankyou.html?source=production-check",
    status: 301,
    location: "https://www.isecure.fi/thankyou/?source=production-check",
  },
  {
    name: "Missing pages return the site's 404 page with HTTP 404",
    url: "https://www.isecure.fi/this-page-does-not-exist/",
    status: 404,
    contentType: "text/html",
    contains: '<meta name="robots" content="noindex, nofollow">',
  },
];

let failures = 0;

// Older rollback targets intentionally keep their original cache policy. New
// releases declare this policy in their manifest so verification covers both
// root HTML and the separately uploaded directory aliases.
const manifestResponse = await fetch(
  "https://www.isecure.fi/release-manifest.json",
);
const deployedManifest = manifestResponse.ok
  ? await manifestResponse.json()
  : {};
if (deployedManifest.cachePolicy === "revalidate-stable-urls-v1") {
  for (const check of checks) {
    if (
      check.status === 200 &&
      ["text/html", "application/xml"].includes(check.contentType)
    ) {
      check.cacheControl = "public, max-age=0, must-revalidate";
    }
  }
}

const expectedRelease = process.env.EXPECTED_RELEASE;
if (expectedRelease) {
  checks.push({
    name: "Expected immutable website release is active",
    url: "https://www.isecure.fi/release-manifest.json",
    status: 200,
    contentType: "application/json",
    contains: `"revision": "${expectedRelease}"`,
  });
}

for (const check of checks) {
  try {
    const response = await fetch(check.url, { redirect: "manual" });
    const location = response.headers.get("location");
    const statusMatches = response.status === check.status;
    const locationMatches =
      check.location === undefined || location === check.location;
    const contentType = response.headers.get("content-type") ?? "";
    const contentTypeMatches =
      check.contentType === undefined ||
      contentType.includes(check.contentType);
    const cacheControl = response.headers.get("cache-control") ?? "";
    const cacheControlMatches =
      check.cacheControl === undefined || cacheControl === check.cacheControl;
    const expectedContents = Array.isArray(check.contains)
      ? check.contains
      : check.contains === undefined
        ? []
        : [check.contains];
    const excludedContents = Array.isArray(check.excludes)
      ? check.excludes
      : check.excludes === undefined
        ? []
        : [check.excludes];
    const body =
      expectedContents.length === 0 && excludedContents.length === 0
        ? ""
        : await response.text();
    if (check.validateOpenApi) {
      const errors = validateOpenApi(JSON.parse(body));
      if (errors.length > 0) throw new Error(errors.join("; "));
    }
    const bodyMatches =
      expectedContents.length === 0 ||
      expectedContents.every((expected) => body.includes(expected));
    const bodyExcludes = excludedContents.every(
      (excluded) => !body.includes(excluded),
    );

    if (
      !statusMatches ||
      !locationMatches ||
      !contentTypeMatches ||
      !cacheControlMatches ||
      !bodyMatches ||
      !bodyExcludes
    ) {
      failures += 1;
      console.error(
        `FAIL ${check.name}: status=${response.status}, location=${location ?? "-"}, content-type=${contentType || "-"}, cache-control=${cacheControl || "-"}`,
      );
      continue;
    }

    console.log(`PASS ${check.name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${check.name}: ${error.message}`);
  }
}

const homepage = await fetch("https://www.isecure.fi/");
const requiredHeaders = [
  "strict-transport-security",
  "x-content-type-options",
  "x-frame-options",
  "referrer-policy",
];

for (const header of requiredHeaders) {
  if (!homepage.headers.has(header)) {
    failures += 1;
    console.error(`FAIL homepage is missing ${header}`);
  } else {
    console.log(`PASS homepage sends ${header}`);
  }
}

if (failures > 0) {
  process.exitCode = 1;
  console.error(`${failures} production check(s) failed`);
} else {
  console.log("All production checks passed");
}
