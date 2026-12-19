import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const root = process.cwd();
const dist = resolve(root, "dist");
const failures = [];
// Installers are served by the dedicated /app/ CDN origin, outside the Astro release.
const adminAppRelease = JSON.parse(
  readFileSync(join(root, "src/data/admin-app-release.json"), "utf8"),
);
const adminAppDownloads = new Set([
  adminAppRelease.macOS,
  adminAppRelease.windows,
]);

if (!existsSync(dist)) {
  throw new Error("dist/ does not exist; run the Astro build first");
}

function findFiles(directory, extension) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory()
      ? findFiles(path, extension)
      : path.endsWith(extension)
        ? [path]
        : [];
  });
}

function count(html, pattern) {
  return html.match(pattern)?.length ?? 0;
}

function localTargetExists(target, sourceFile) {
  if (
    target.startsWith("#") ||
    target.startsWith("mailto:") ||
    target.startsWith("tel:") ||
    target.startsWith("data:") ||
    target.startsWith("javascript:")
  ) {
    return true;
  }

  let url;
  try {
    const sourceRoute = `/${relative(dist, sourceFile).split(sep).join("/")}`;
    url = new URL(target, new URL(sourceRoute, "https://www.isecure.fi"));
  } catch {
    return false;
  }

  if (url.hostname !== "www.isecure.fi") return true;
  if (adminAppDownloads.has(url.href)) return true;
  const pathname = decodeURIComponent(url.pathname);
  const relativePath = pathname.replace(/^\//, "");
  const candidates = pathname.endsWith("/")
    ? [join(dist, relativePath, "index.html")]
    : [join(dist, relativePath), join(dist, relativePath, "index.html")];
  return candidates.some((candidate) => existsSync(candidate));
}

// A zero-byte icon still returns HTTP 200. Check the PNG header and dimensions.
function checkIcon(path, width, height) {
  const png = readFileSync(join(dist, path));
  if (
    png.length < 33 ||
    png.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
    png.readUInt32BE(16) !== width ||
    png.readUInt32BE(20) !== height
  )
    failures.push(`${path}: expected a ${width} × ${height} PNG`);
}
checkIcon("apple-touch-icon.png", 180, 180);
checkIcon("images/isecure-icon-256.png", 256, 256);

const wordmark = "/images/isecure-logo.svg";
const svg = readFileSync(join(dist, wordmark), "utf8");
if (
  !svg.includes('viewBox="0 0 161 61"') ||
  /<(?:image|script|text|foreignObject)\b/i.test(svg)
) {
  failures.push(
    "Expected a self-contained vector wordmark with the original aspect ratio",
  );
}

const htmlFiles = findFiles(dist, ".html");
for (const file of htmlFiles) {
  const html = readFileSync(file, "utf8");
  const page = relative(dist, file).split(sep).join("/");
  if (html.includes("/images/isecure-small-logo.png")) {
    failures.push(page + ": legacy raster wordmark still in use");
  }
  const isSiteVerification = html
    .trim()
    .startsWith("google-site-verification:");
  const isIndexable =
    !isSiteVerification &&
    !/<meta name="robots" content="[^"]*noindex/i.test(html);

  if (isIndexable) {
    if (count(html, /<title(?:\s|>)/gi) !== 1) {
      failures.push(`${page}: expected exactly one title`);
    }
    if (count(html, /<meta name="description"/gi) !== 1) {
      failures.push(`${page}: expected exactly one meta description`);
    }
    if (count(html, /<link rel="canonical"/gi) !== 1) {
      failures.push(`${page}: expected exactly one canonical link`);
    }
    if (count(html, /<h1(?:\s|>)/gi) !== 1) {
      failures.push(`${page}: expected exactly one H1`);
    }
    const internalTaskId = html.match(
      /\b(?!(?:ISO|RFC|SHA)-)[A-Z]{3,}[A-Z0-9]*-\d{3}\b/u,
    )?.[0];
    if (internalTaskId) {
      failures.push(`${page}: internal task ID is public: ${internalTaskId}`);
    }
    if (!html.includes('<meta name="isecure-analytics" content="automatic">')) {
      failures.push(`${page}: automatic analytics marker is missing`);
    }
    // One parseable JSON-LD graph per page; translated marketing pages must
    // also carry the shared Organization node and a BreadcrumbList.
    const jsonLd = [
      ...html.matchAll(
        /<script type="application\/ld\+json">([\s\S]*?)<\/script>/gu,
      ),
    ].map((match) => match[1]);
    if (jsonLd.length !== 1) {
      failures.push(`${page}: expected exactly one JSON-LD script`);
    }
    for (const text of jsonLd) {
      try {
        JSON.parse(text);
      } catch {
        failures.push(`${page}: JSON-LD does not parse`);
      }
    }
    if (/hreflang=/u.test(html)) {
      for (const required of [
        '"@id":"https://www.isecure.fi/#organization"',
        '"@type":"BreadcrumbList"',
      ]) {
        if (!jsonLd.join("").includes(required)) {
          failures.push(`${page}: JSON-LD is missing ${required}`);
        }
      }
    }
  }

  for (const match of html.matchAll(
    /<a\b[^>]*data-analytics-item-id[^>]*>/giu,
  )) {
    const tag = match[0];
    for (const attribute of [
      "data-analytics-content-type",
      "data-analytics-item-id",
      "data-analytics-source",
    ]) {
      const value = tag.match(new RegExp(`${attribute}="([^"]+)`, "u"))?.[1];
      if (!value || !/^[a-z0-9_-]+$/u.test(value)) {
        failures.push(`${page}: unsafe or incomplete ${attribute}`);
      }
    }
  }

  if (
    /Banking Data API/iu.test(html) ||
    /href="\/(?:en\/|se\/)?data-api\//u.test(html)
  ) {
    failures.push(
      `${page}: retired Banking Data API wording or route is public`,
    );
  }

  const links = [
    ...html.matchAll(/<(?:a|link|script|img)\b[^>]*(?:href|src)="([^"]+)"/gi),
  ].map((match) => match[1]);
  for (const target of links) {
    if (!localTargetExists(target, file)) {
      failures.push(`${page}: broken local target ${target}`);
    }
  }

  for (const match of html.matchAll(
    /<(script|img)\b[^>]*\bsrc="(https?:\/\/[^"]+)"|<link\b[^>]*\brel="(?:stylesheet|preload)"[^>]*\bhref="(https?:\/\/[^"]+)"/giu,
  )) {
    const remoteUrl = match[2] ?? match[3];
    if (remoteUrl) {
      failures.push(`${page}: remote runtime asset ${remoteUrl}`);
    }
  }
}

const contactSource = readFileSync(
  join(root, "src", "components", "Contact.astro"),
  "utf8",
);
const translationSource = readFileSync(
  join(root, "src", "store", "translations.ts"),
  "utf8",
);
for (const [behavior, pattern] of [
  [
    "invalid fields expose aria-invalid",
    /setAttribute\("aria-invalid", "true"\)/u,
  ],
  ["editing clears stale aria-invalid", /removeAttribute\("aria-invalid"\)/u],
  [
    "invalid submission announces the localized summary",
    /result\.textContent = getText\(\s*"contactForm\.validation\.required"/u,
  ],
  [
    "invalid submission focuses the first invalid field",
    /querySelector<[^>]+>\(\s*"#contactForm \.is-invalid"[\s\S]*?\?\.focus\(\)/u,
  ],
]) {
  if (!pattern.test(contactSource)) {
    failures.push(`Contact form: ${behavior} guard is missing`);
  }
}

for (const [relativeFile, requiredSummary] of [
  ["index.html", "Anna nimi, sähköposti ja viesti."],
  ["en/index.html", "Please provide name, email and message."],
  ["se/index.html", "Ange namn, e-post och meddelande."],
]) {
  const html = readFileSync(join(dist, relativeFile), "utf8");
  if (
    !html.includes('id="result" role="status" aria-live="polite"') ||
    !translationSource.includes(requiredSummary)
  ) {
    failures.push(
      `${relativeFile}: localized accessible contact validation is incomplete`,
    );
  }
}

const analyticsBundles = findFiles(dist, ".js").filter((file) =>
  readFileSync(file, "utf8").includes("www.googletagmanager.com/gtag/js"),
);
if (analyticsBundles.length !== 1) {
  failures.push(
    `analytics: expected one automatic loader bundle, found ${analyticsBundles.length}`,
  );
}

for (const extension of [".html", ".json", ".js", ".txt", ".xml"]) {
  for (const file of findFiles(dist, extension)) {
    const content = readFileSync(file, "utf8");
    // Technical references must give the exact server URL and authentication audience.
    // Keep internal stage names out of all marketing pages and other public assets.
    const technicalSpec = [
      "apis/processing/openapi.json",
      "apis/bank-simulator/openapi.json",
    ].includes(relative(dist, file).split(sep).join("/"));
    const reviewedContent = technicalSpec
      ? content
          .replaceAll("https://processing-api.test.isecure.fi", "TEST_SERVER")
          .replaceAll("isecure-processing-gpgtest-v1", "TEST_AUDIENCE")
      : content;
    if (/gpgtest/iu.test(reviewedContent)) {
      failures.push(
        `${relative(dist, file)}: internal API Gateway stage name is public`,
      );
    }
  }
}

const searchIntentPages = [
  [
    "camt-053/index.html",
    "Mikä on camt.053? ISO 20022 -tiliote",
    "camt053",
    "camt.053",
  ],
  [
    "en/camt-053/index.html",
    "camt.053 bank statements: XML example and fields",
    "camt053",
    "camt.053",
  ],
  [
    "se/camt-053/index.html",
    "Vad är camt.053? Ett ISO 20022-kontoutdrag",
    "camt053",
    "camt.053",
  ],
  [
    "camt-054/index.html",
    "Mikä on camt.054? Veloitus- ja hyvitysilmoitus",
    "camt054",
    "camt.054",
  ],
  [
    "en/camt-054/index.html",
    "camt.054 notifications: XML example and camt.053 comparison",
    "camt054",
    "camt.054",
  ],
  [
    "se/camt-054/index.html",
    "Vad är camt.054? En debet- och kreditavisering",
    "camt054",
    "camt.054",
  ],
  [
    "pain-002/index.html",
    "Mikä on pain.002? Maksun statusraportti",
    "pain002",
    "pain.002",
  ],
  [
    "en/pain-002/index.html",
    "pain.002 payment status: codes and XML example",
    "pain002",
    "pain.002",
  ],
  [
    "se/pain-002/index.html",
    "Vad är pain.002? En statusrapport för betalningar",
    "pain002",
    "pain.002",
  ],
];
for (const [
  relativeFile,
  heading,
  compactSpelling,
  messageId,
] of searchIntentPages) {
  const file = join(dist, relativeFile);
  if (!existsSync(file)) {
    failures.push(`Search intent: missing ${relativeFile}`);
    continue;
  }
  const html = readFileSync(file, "utf8");
  if (!html.includes(`>${heading}</h1>`)) {
    failures.push(`${relativeFile}: expected search-intent H1 is missing`);
  }
  if (!html.includes(compactSpelling)) {
    failures.push(`${relativeFile}: common compact spelling is missing`);
  }
  const officialSource = `https://www.iso20022.org/iso-20022-message-definitions?search=${messageId}`;
  if (!html.includes(`href="${officialSource}"`)) {
    failures.push(`${relativeFile}: official ISO 20022 source is missing`);
  }
}

// Keep the worked examples and displayed XML together.
for (const [page, firstHeading, terms] of [
  [
    "pain-002",
    "Why was my payment rejected?",
    ["AC01", "AM04", "AM05", "DT01", "SUP-20772", "SUP-20771"],
  ],
  [
    "camt-054",
    "How to match the €1,240 payment to an invoice",
    ["INV-10452", "RF7010452", "€3,480", "€2,240", "CRDT", "BOOK"],
  ],
]) {
  const html = readFileSync(join(dist, "en", page, "index.html"), "utf8");
  const article = html.split('<article class="guide-page"')[1] ?? "";
  const [lead, example = ""] = article.split('id="xml-example"');
  const xml = example.match(/<pre[^>]*>(.*?)<\/pre>/su)?.[1] ?? "";
  const sampleValues =
    page === "pain-002"
      ? ["SUP-20772", "RJCT", "AC01", "SUP-20771", "ACCP", "PART"]
      : [
          "INV-10452",
          "RF7010452",
          "3480.00",
          "1240.00",
          "2240.00",
          "CRDT",
          "BOOK",
        ];
  if (
    sampleValues.some((value) => !xml.includes(value)) ||
    !lead.match(/<h2[^>]*>([^<]+)<\/h2>/u)?.[1]?.includes(firstHeading) ||
    terms.some((term) => !lead.includes(term))
  )
    failures.push(`English ${page} worked example missing before XML`);
}

const dailyCashPages = [
  ["daily-cash/index.html", "/daily-cash/", "fi"],
  ["en/daily-cash/index.html", "/en/daily-cash/", "en"],
  ["se/daily-cash/index.html", "/se/daily-cash/", "sv"],
];
for (const [relativeFile, canonicalPath, htmlLang] of dailyCashPages) {
  const file = join(dist, relativeFile);
  if (!existsSync(file)) {
    failures.push(`Daily Cash preview: missing ${relativeFile}`);
    continue;
  }
  const html = readFileSync(file, "utf8");
  if (!html.includes('<meta name="robots" content="noindex, nofollow">')) {
    failures.push(`${relativeFile}: preview must remain noindex and nofollow`);
  }
  if (
    !html.includes(
      `rel="canonical" href="https://www.isecure.fi${canonicalPath}"`,
    )
  ) {
    failures.push(`${relativeFile}: wrong Daily Cash canonical URL`);
  }
  if (!html.includes(`<html lang="${htmlLang}"`)) {
    failures.push(`${relativeFile}: wrong document language`);
  }
  if (!html.includes('data-synthetic-preview="true"')) {
    failures.push(`${relativeFile}: synthetic product-data marker is missing`);
  }
  if (/schema\.org\/(?:InStock|PreOrder)/iu.test(html)) {
    failures.push(
      `${relativeFile}: preview must not publish an availability claim`,
    );
  }
}

const invoicingPages = [
  [
    "invoicing/index.html",
    "/invoicing/",
    "fi",
    "Maksun toimeenpano",
    "Asiakirja ≠ hyväksyntä ≠ maksu ≠ selvitys ≠ kirjanpito",
  ],
  [
    "en/invoicing/index.html",
    "/en/invoicing/",
    "en",
    "Payment execution",
    "Document ≠ approval ≠ payment ≠ settlement ≠ bookkeeping",
  ],
  [
    "se/invoicing/index.html",
    "/se/invoicing/",
    "sv",
    "Betalningsutförande",
    "Dokument ≠ godkännande ≠ betalning ≠ avveckling ≠ bokföring",
  ],
];
for (const [
  relativeFile,
  canonicalPath,
  htmlLang,
  paymentExecution,
  lifecycleBoundary,
] of invoicingPages) {
  const file = join(dist, relativeFile);
  if (!existsSync(file)) {
    failures.push(`Invoicing preview: missing ${relativeFile}`);
    continue;
  }
  const html = readFileSync(file, "utf8");
  if (!html.includes('<meta name="robots" content="noindex, nofollow">')) {
    failures.push(`${relativeFile}: preview must remain noindex and nofollow`);
  }
  if (
    !html.includes(
      `rel="canonical" href="https://www.isecure.fi${canonicalPath}"`,
    )
  ) {
    failures.push(`${relativeFile}: wrong Invoicing canonical URL`);
  }
  if (!html.includes(`<html lang="${htmlLang}"`)) {
    failures.push(`${relativeFile}: wrong document language`);
  }
  if (!html.includes('data-synthetic-preview="true"')) {
    failures.push(`${relativeFile}: synthetic product-data marker is missing`);
  }
  if (!html.includes(paymentExecution)) {
    failures.push(
      `${relativeFile}: payment execution must remain a separate lifecycle state`,
    );
  }
  if (!html.includes(lifecycleBoundary)) {
    failures.push(
      `${relativeFile}: localized lifecycle-boundary warning is missing`,
    );
  }
  if (/schema\.org\/(?:InStock|PreOrder)/iu.test(html)) {
    failures.push(
      `${relativeFile}: preview must not publish an availability claim`,
    );
  }
}

const bankSimulatorPages = [
  [
    "bank-simulator/index.html",
    "/bank-simulator/",
    "fi",
    "Pankkisimulaattori",
    "Testiympäristö",
    "Rekisteröinti vaaditaan",
    "Maksullinen tilaus vaaditaan",
    "Pyydä käyttöoikeus",
  ],
  [
    "en/bank-simulator/index.html",
    "/en/bank-simulator/",
    "en",
    "Bank Simulator",
    "Test environment",
    "Registration required",
    "Paid subscription required",
    "Request access",
  ],
  [
    "se/bank-simulator/index.html",
    "/se/bank-simulator/",
    "sv",
    "Banksimulator",
    "Testmiljö",
    "Registrering krävs",
    "Betald prenumeration krävs",
    "Begär åtkomst",
  ],
];
const simulatorGuideUrls = [
  "https://www.isecure.fi/bank-simulator/",
  "https://www.isecure.fi/en/bank-simulator/",
  "https://www.isecure.fi/se/bank-simulator/",
];
const simulatorExampleUrl =
  "https://github.com/isecurefi/isecure-ts-client/blob/main/examples/bank-simulator/README.md";
for (const [
  relativeFile,
  canonicalPath,
  htmlLang,
  heading,
  environmentLabel,
  registrationLabel,
  subscriptionLabel,
  admissionLabel,
] of bankSimulatorPages) {
  const file = join(dist, relativeFile);
  if (!existsSync(file)) {
    failures.push(`Bank Simulator: missing ${relativeFile}`);
    continue;
  }
  const html = readFileSync(file, "utf8");
  if (
    !html.includes(
      `rel="canonical" href="https://www.isecure.fi${canonicalPath}"`,
    )
  ) {
    failures.push(`${relativeFile}: wrong Bank Simulator canonical URL`);
  }
  if (!html.includes(`<html lang="${htmlLang}"`)) {
    failures.push(`${relativeFile}: wrong document language`);
  }
  if (!new RegExp(`<h1[^>]*>${heading}</h1>`, "u").test(html)) {
    failures.push(`${relativeFile}: localized Bank Simulator H1 is missing`);
  }
  for (const guideUrl of simulatorGuideUrls) {
    if (!html.includes(`rel="alternate"`) || !html.includes(guideUrl)) {
      failures.push(
        `${relativeFile}: reciprocal Bank Simulator language links are incomplete`,
      );
      break;
    }
  }
  for (const requiredText of [
    "Beta",
    environmentLabel,
    registrationLabel,
    subscriptionLabel,
    admissionLabel,
    "https://ws-api.test.isecure.fi/v2",
    "simulator",
    "camt.053.001.02",
    "pain.001.001.09",
    "pain.002.001.10",
    "camt.054.001.02",
    simulatorExampleUrl,
  ]) {
    if (!html.includes(requiredText)) {
      failures.push(`${relativeFile}: missing simulator fact ${requiredText}`);
    }
  }
  const processingPath =
    htmlLang === "fi"
      ? "/processing-api/"
      : htmlLang === "sv"
        ? "/se/processing-api/"
        : "/en/processing-api/";
  if (!html.includes(`href="${processingPath}"`)) {
    failures.push(`${relativeFile}: Processing API cross-link is missing`);
  }
  if (
    !/Kiinteän File Exchange -esimerkin rajat|Limits of the fixed File Exchange example|Begränsningar i det fasta File Exchange-exemplet/u.test(
      html,
    ) ||
    !/Nykyiset Processing- ja Pankkisimulaattori-esimerkit|current Processing and Bank Simulator examples|nuvarande Processing- och Banksimulator-exemplen/u.test(
      html,
    )
  ) {
    failures.push(
      `${relativeFile}: current simulator configuration or manual-journey boundary is missing`,
    );
  }
  if (
    !/täsmälleen sama File Exchange API|exact same File Exchange API|exakt samma File Exchange API/iu.test(
      html,
    )
  ) {
    failures.push(
      `${relativeFile}: same File Exchange API test-to-bank boundary is missing`,
    );
  }
}

for (const entryPage of ["index.html", "en/index.html", "se/index.html"]) {
  const html = readFileSync(join(dist, entryPage), "utf8");
  if (/href="\/(?:en\/|se\/)?daily-cash\//u.test(html)) {
    failures.push(
      `${entryPage}: Daily Cash must remain outside public navigation`,
    );
  }
  if (/href="\/(?:en\/|se\/)?invoicing\//u.test(html)) {
    failures.push(
      `${entryPage}: Invoicing must remain outside public navigation`,
    );
  }
  if (
    !/href="\/(?:en\/|se\/)?products\//u.test(html) ||
    !html.includes('id="products"') ||
    !html.includes('data-catalog-entry="bank-simulation"')
  ) {
    failures.push(
      `${entryPage}: product navigation or homepage product overview is missing`,
    );
  }
  if (!html.includes("camt.053.001.02")) {
    failures.push(`${entryPage}: fresh-user simulator statement is missing`);
  }
}

const productIndexPages = [
  [
    "products/index.html",
    "/products/",
    "fi",
    "Valitse työnkulkuusi sopiva tuote",
    "Tuotteet",
    "Pankkiyhteydet",
    [
      "Beta",
      "GA",
      "Testiympäristö",
      "Tuotanto",
      "Rekisteröinti vaaditaan",
      "Maksullinen tilaus vaaditaan",
      "Tilausta ei vaadita",
      "Avoin rekisteröinti",
      "Pyydä käyttöoikeus",
    ],
  ],
  [
    "en/products/index.html",
    "/en/products/",
    "en",
    "Choose the product that fits your workflow",
    "Products",
    "Bank Connectivity",
    [
      "Beta",
      "GA",
      "Test environment",
      "Production",
      "Registration required",
      "Paid subscription required",
      "No subscription required",
      "Open registration",
      "Request access",
    ],
  ],
  [
    "se/products/index.html",
    "/se/products/",
    "sv",
    "Välj produkten som passar ert arbetsflöde",
    "Produkter",
    "Bankförbindelser",
    [
      "Beta",
      "GA",
      "Testmiljö",
      "Produktion",
      "Registrering krävs",
      "Betald prenumeration krävs",
      "Ingen prenumeration krävs",
      "Öppen registrering",
      "Begär åtkomst",
    ],
  ],
];
const productIndexUrls = productIndexPages.map(
  ([, canonicalPath]) => `https://www.isecure.fi${canonicalPath}`,
);
for (const [
  relativeFile,
  canonicalPath,
  htmlLang,
  heading,
  sectionHeading,
  connectivityName,
  requiredAccessLabels,
] of productIndexPages) {
  const file = join(dist, relativeFile);
  if (!existsSync(file)) {
    failures.push(`Product index: missing ${relativeFile}`);
    continue;
  }
  const html = readFileSync(file, "utf8");
  if (!html.includes(`<html lang="${htmlLang}"`)) {
    failures.push(`${relativeFile}: wrong product-index document language`);
  }
  if (
    !html.includes(
      `rel="canonical" href="https://www.isecure.fi${canonicalPath}"`,
    )
  ) {
    failures.push(`${relativeFile}: wrong product-index canonical URL`);
  }
  if (!new RegExp(`<h1[^>]*>${heading}`, "u").test(html)) {
    failures.push(`${relativeFile}: localized product-index H1 is missing`);
  }
  if (
    !new RegExp(`<section[^>]*aria-label="${sectionHeading}"[^>]*>`, "u").test(
      html,
    )
  ) {
    failures.push(`${relativeFile}: accessible catalog label is missing`);
  }
  if (/<h2[^>]*>Products<\/h2>/iu.test(html)) {
    failures.push(
      `${relativeFile}: redundant visible Products heading remains`,
    );
  }
  if (count(html, /data-catalog-entry="[^"]+"/gu) !== 3) {
    failures.push(
      `${relativeFile}: expected three entries in one catalog grid`,
    );
  }
  if (
    count(
      html,
      /<article\b[^>]*data-catalog-entry="[^"]+"[^>]*>[\s\S]*?<h3[\s\S]*?<\/h3>[\s\S]*?data-card-content[\s\S]*?data-card-access="true"[\s\S]*?<\/article>/gu,
    ) !== 3
  ) {
    failures.push(
      `${relativeFile}: card order must be product name, then content and access`,
    );
  }
  for (const [, id, card] of html.matchAll(
    /<article\b[^>]*data-catalog-entry="([^"]+)"[^>]*>([\s\S]*?)<\/article>/gu,
  )) {
    const hasBadge = card.includes('data-card-labels="true"');
    if (hasBadge !== (id !== "bank-simulation")) {
      failures.push(
        `${relativeFile}: incorrect maturity badge visibility for ${id}`,
      );
    }
  }
  if (
    /Available and testable products|Developer surfaces|Products and APIs|Tuotteet ja API:t|Produkter och API:er/iu.test(
      html,
    )
  ) {
    failures.push(`${relativeFile}: obsolete split catalog headings remain`);
  }
  for (const indexUrl of productIndexUrls) {
    if (!html.includes(indexUrl)) {
      failures.push(
        `${relativeFile}: reciprocal product-index hreflang is incomplete`,
      );
      break;
    }
  }
  const routePrefix =
    htmlLang === "fi" ? "" : htmlLang === "sv" ? "/se" : "/en";
  for (const requiredLink of [
    `${routePrefix}/web-services/`,
    `${routePrefix}/bank-simulator/`,
    `${routePrefix}/processing-api/`,
  ]) {
    if (!html.includes(`href="${requiredLink}"`)) {
      failures.push(`${relativeFile}: missing catalog link ${requiredLink}`);
    }
  }
  if (/href="\/(?:en\/|se\/)?(?:daily-cash|invoicing)\//u.test(html)) {
    failures.push(
      `${relativeFile}: draft product leaked into the public catalog`,
    );
  }
  for (const requiredName of [connectivityName, "Processing API"]) {
    if (!html.includes(requiredName)) {
      failures.push(`${relativeFile}: missing API boundary ${requiredName}`);
    }
  }
  if (html.includes('data-catalog-entry="file-exchange-api"')) {
    failures.push(
      `${relativeFile}: File Exchange duplicates the Bank Connectivity product`,
    );
  }
  for (const requiredLabel of requiredAccessLabels) {
    if (!html.includes(requiredLabel)) {
      failures.push(
        `${relativeFile}: missing product stage or access label ${requiredLabel}`,
      );
    }
  }
  if (
    !html.includes('id="test-journey-title"') ||
    !/Nykyiset esimerkit ajetaan erikseen|current examples run separately|nuvarande exemplen körs separat/iu.test(
      html,
    )
  ) {
    failures.push(
      `${relativeFile}: test-before-bank journey or its current limitation is missing`,
    );
  }
  if (
    !/sama File Exchange API|same File Exchange API|samma File Exchange API/iu.test(
      html,
    )
  ) {
    failures.push(
      `${relativeFile}: test and real-bank destinations must use the same File Exchange API`,
    );
  }
  if (
    /Korvaa simulaattorin|Replaces the simulator|Ersätter simulatorn/iu.test(
      html,
    )
  ) {
    failures.push(
      `${relativeFile}: real-bank copy must not imply replacement of the simulator integration`,
    );
  }
}

const processingApiPages = [
  [
    "processing-api/index.html",
    "/processing-api/",
    "fi",
    "Valmistele pankin maksuaineistot hallitusti",
    "Tuotanto",
    "Rekisteröinti vaaditaan",
    "Maksullinen tilaus vaaditaan",
    "Normaali käyttöönotto",
  ],
  [
    "en/processing-api/index.html",
    "/en/processing-api/",
    "en",
    "Prepare and validate bank payment files",
    "Production",
    "Registration required",
    "Paid subscription required",
    "Standard onboarding",
  ],
  [
    "se/processing-api/index.html",
    "/se/processing-api/",
    "sv",
    "Förbered och kontrollera bankens betalningsfiler",
    "Produktion",
    "Registrering krävs",
    "Betald prenumeration krävs",
    "Normal onboarding",
  ],
];
const processingApiUrls = processingApiPages.map(
  ([, canonicalPath]) => `https://www.isecure.fi${canonicalPath}`,
);
const processingExampleUrl =
  "https://github.com/isecurefi/isecure-ts-client/blob/main/examples/processing-generate-file/README.md";
for (const [
  relativeFile,
  canonicalPath,
  htmlLang,
  heading,
  environmentLabel,
  registrationLabel,
  subscriptionLabel,
  admissionLabel,
] of processingApiPages) {
  const file = join(dist, relativeFile);
  if (!existsSync(file)) {
    failures.push(`Processing API: missing ${relativeFile}`);
    continue;
  }
  const html = readFileSync(file, "utf8");
  if (!html.includes(`<html lang="${htmlLang}"`)) {
    failures.push(`${relativeFile}: wrong Processing API document language`);
  }
  if (!new RegExp(`<h1[^>]*>${heading}</h1>`, "u").test(html)) {
    failures.push(
      `${relativeFile}: plain-language Processing API H1 is missing`,
    );
  }
  if (
    !html.includes(
      `rel="canonical" href="https://www.isecure.fi${canonicalPath}"`,
    )
  ) {
    failures.push(`${relativeFile}: wrong Processing API canonical URL`);
  }
  for (const url of processingApiUrls) {
    if (!html.includes(url)) {
      failures.push(
        `${relativeFile}: reciprocal Processing API hreflang is incomplete`,
      );
      break;
    }
  }
  for (const marker of [
    'data-catalog-record="processing-api"',
    'data-catalog-kind="product"',
    'data-catalog-stage="beta"',
    'data-catalog-visibility="soft-launch"',
    "Beta",
    "Nordea",
    environmentLabel,
    registrationLabel,
    subscriptionLabel,
    admissionLabel,
    "Bank Connectivity",
    "pain.001.001.09",
    processingExampleUrl,
  ]) {
    if (!html.includes(marker)) {
      failures.push(
        `${relativeFile}: missing Processing API boundary ${marker}`,
      );
    }
  }
  const simulatorPath =
    htmlLang === "fi"
      ? "/bank-simulator/"
      : htmlLang === "sv"
        ? "/se/bank-simulator/"
        : "/en/bank-simulator/";
  if (!html.includes(`href="${simulatorPath}"`)) {
    failures.push(`${relativeFile}: Bank Simulator test-path link is missing`);
  }
  if (
    !/Vanha Processing–Pankkisimulaattori-esimerkki edellyttää poistettua testipalvelua|historical Processing-to-Simulator example requires the retired test service|historiska Processing–Banksimulator-exemplet kräver den avvecklade testtjänsten/iu.test(
      html,
    )
  ) {
    failures.push(
      `${relativeFile}: retired Processing example boundary is missing`,
    );
  }
}

for (const retiredPath of [
  "data-api/index.html",
  "en/data-api/index.html",
  "se/data-api/index.html",
]) {
  if (existsSync(join(dist, retiredPath))) {
    failures.push(`Retired Banking Data API page still exists: ${retiredPath}`);
  }
}

for (const [relativeFile, recordId, stage, visibility] of [
  ["web-services/index.html", "bank-connectivity", "ga", "promoted"],
  ["bank-simulator/index.html", "bank-simulation", "beta", "soft-launch"],
  ["daily-cash/index.html", "daily-cash", "planned", "draft"],
  ["invoicing/index.html", "invoicing", "planned", "draft"],
]) {
  const html = readFileSync(join(dist, relativeFile), "utf8");
  for (const marker of [
    `data-catalog-record="${recordId}"`,
    `data-catalog-stage="${stage}"`,
    `data-catalog-visibility="${visibility}"`,
  ]) {
    if (!html.includes(marker)) {
      failures.push(`${relativeFile}: missing registry marker ${marker}`);
    }
  }
}

for (const [relativeFile, simulatorPath, reason] of [
  [
    "web-services/index.html",
    "/bank-simulator/",
    "Oikeat pankkikanavat eivät tarjoa vastaavaa asiakkaan hallitsemaa testiympäristöä.",
  ],
  [
    "en/web-services/index.html",
    "/en/bank-simulator/",
    "Real bank channels do not provide an equivalent customer-controlled test environment.",
  ],
  [
    "se/web-services/index.html",
    "/se/bank-simulator/",
    "Riktiga bankkanaler erbjuder inte en motsvarande testmiljö som kunden kan styra.",
  ],
]) {
  const html = readFileSync(join(dist, relativeFile), "utf8");
  if (!html.includes(`href="${simulatorPath}"`) || !html.includes(reason)) {
    failures.push(
      `${relativeFile}: Bank Simulator product link or testing rationale is missing`,
    );
  }
}

for (const [relativeFile, providerId] of [
  ["nordea/index.html", "nordea"],
  ["op/index.html", "op"],
]) {
  const html = readFileSync(join(dist, relativeFile), "utf8");
  if (
    !html.includes(`data-catalog-record="${providerId}"`) ||
    !html.includes(`data-provider-id="${providerId}"`)
  ) {
    failures.push(
      `${relativeFile}: registry-backed provider detail is missing`,
    );
  }
}

const sitemapFiles = findFiles(dist, ".xml").filter((file) =>
  file.includes("sitemap"),
);
for (const sitemapFile of sitemapFiles) {
  if (readFileSync(sitemapFile, "utf8").includes("/daily-cash/")) {
    failures.push(
      `${relative(dist, sitemapFile)}: Daily Cash preview must remain outside sitemaps`,
    );
  }
  if (readFileSync(sitemapFile, "utf8").includes("/invoicing/")) {
    failures.push(
      `${relative(dist, sitemapFile)}: Invoicing preview must remain outside sitemaps`,
    );
  }
}
const sitemapText = sitemapFiles
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");
// Each homepage and bank connection guide must promote its own Odoo locale.
const odooPaths = { fi: "/odoo/", en: "/en/odoo/", sv: "/se/odoo/" };
for (const [lang, path] of Object.entries(odooPaths)) {
  const url = "https://www.isecure.fi" + path;
  for (const source of ["products", "bank-simulator"]) {
    const from = path.replace("odoo/", source + "/");
    const page = readFileSync(join(dist, from, "index.html"), "utf8");
    if (
      !page.includes(`href="${path}"`) ||
      !page.includes('data-analytics-content-type="odoo_guide"')
    )
      failures.push(`${from} needs a tracked link to ${path}`);
  }
  const html = readFileSync(join(dist, path, "index.html"), "utf8");
  const graph = JSON.parse(
    html.match(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/u,
    )?.[1] ?? "{}",
  )["@graph"];
  const collection = graph?.find(
    (node) => node["@type"] === "CollectionPage" && node.url === url,
  );
  const items = collection?.mainEntity?.itemListElement;
  const cards = Array.from(
    html.matchAll(
      /<article\b[^>]*id="example-\d+"[^>]*>([\s\S]*?)<\/article>/gu,
    ),
    ([, card]) => ({
      name: card.match(/<h2\b[^>]*>([^<]+)<\/h2>/u)?.[1],
      url: card.match(
        /href="(https:\/\/apps\.odoo\.com\/apps\/modules\/[^"]+)"/u,
      )?.[1],
    }),
  );
  if (
    !collection?.name?.includes("Odoo") ||
    !collection.name.includes("SEPA") ||
    !html.includes(`<title>${collection.name} | ISECure</title>`) ||
    !html.includes(
      `<meta name="description" content="${collection.description}">`,
    ) ||
    !collection.description.includes("Odoo 19 Community")
  )
    failures.push(`${path}: Odoo metadata and page schema must agree`);
  if (
    collection?.mainEntity?.["@type"] !== "ItemList" ||
    cards.length !== 5 ||
    items?.length !== cards.length ||
    items.some(
      (item, index) =>
        item.position !== index + 1 ||
        item.url !== cards[index].url ||
        item.name !== cards[index].name,
    )
  )
    failures.push(
      `${path}: structured app list must match the visible apps in order`,
    );
  if (
    !html.includes(`<html lang="${lang}"`) ||
    !html.includes('<meta name="robots" content="index, follow">') ||
    !html.includes(`rel="canonical" href="${url}"`) ||
    !sitemapText.includes(`<loc>${url}</loc>`)
  ) {
    failures.push(
      `${path}: Odoo locale, canonical, robots or sitemap entry missing`,
    );
  }
  for (const [code, route] of Object.entries({
    ...odooPaths,
    "x-default": odooPaths.en,
  })) {
    if (
      !html.includes(`hreflang="${code}" href="https://www.isecure.fi${route}"`)
    )
      failures.push(`${path}: missing ${code} alternate`);
  }
  for (const app of [
    "bank_statement",
    "bank_payment",
    "maventa",
    "mobilepay",
    "reconciliation",
  ]) {
    if (
      !html.includes(
        `href="https://apps.odoo.com/apps/modules/19.0/isecure_${app}"`,
      ) ||
      !html.includes(`src="/images/odoo/${app}.png"`) ||
      !html.includes(`data-analytics-item-id="${app}"`) ||
      !html.includes(`aria-controls="art-${app}"`) ||
      !html.includes(`id="art-${app}"`)
    )
      failures.push(`${path}: missing ${app} card`);
  }
  if (
    html.includes("preview/odoo/") ||
    (html.match(/data-choice="\d+"/g) ?? []).length !== 5 ||
    (html.match(/data-analytics-content-type="odoo_app"/g) ?? []).length !==
      5 ||
    !html.includes('id="setup"') ||
    !html.includes(
      'href="https://apps.odoo.com/apps/browse?repo_maintainer_id=1287832"',
    ) ||
    !html.includes('data-analytics-item-id="odoo_all_apps"') ||
    !html.includes('data-analytics-item-id="odoo_contact"') ||
    !html.includes('data-analytics-item-id="odoo_setup"') ||
    !html.includes('data-annual="9480"') ||
    !html.includes('data-opening="10000"')
  )
    failures.push(
      `${path}: check the Odoo walkthrough, pricing and setup links`,
    );
  const home = readFileSync(
    join(dist, path.replace("odoo/", ""), "index.html"),
    "utf8",
  );
  const root = path.replace("odoo/", "");
  const footer = home.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/u)?.[1];
  if (!footer?.includes(`href="${path}"`))
    failures.push(root + ": missing localised Odoo link in the footer");
  const guidePath = root + "pankkiyhteys/";
  const guide = readFileSync(join(dist, guidePath, "index.html"), "utf8");
  const expectedRates = {
    fi: [
      "7,90 € / pankkitili / kk",
      "Alkaen 38 € / kk",
      "100 € yritystä kohden",
      "200 € integraattoria kohden",
    ],
    en: [
      "€7.90 per account per month",
      "From €38 a month",
      "€100 per company",
      "€200 per integrator",
    ],
    sv: [
      "7,90 € per konto och månad",
      "Från 38 € i månaden",
      "Varje företag betalar en engångsavgift på 100 €",
      "Varje integratör betalar en engångsavgift på 200 €",
    ],
  }[lang];
  for (const [route, page] of [
    [root, home],
    [guidePath, guide],
  ]) {
    const links = [...page.matchAll(/<a\s[^>]*>/gu)].map((match) => match[0]);
    const expectedSource = route === root ? "homepage-pricing" : "pankkiyhteys";
    if (
      !links.some(
        (link) =>
          link.includes('href="' + path + '"') &&
          link.includes('data-analytics-content-type="odoo_guide"') &&
          link.includes('data-analytics-source="' + expectedSource + '"'),
      )
    )
      failures.push(route + ": missing localised Odoo link in pricing");
    const content = page
      .replace(/<script[^>]*>.*?<\/script>/gsu, "")
      .replace(/\s+/gu, " ");
    if (
      ![...expectedRates, 'data-plan="accounts"', 'data-plan="licences"'].every(
        (text) => content.includes(text),
      ) ||
      (content.match(/<dd\b[^>]*\bdata-year\b/gu) ?? []).length !== 2 ||
      !(lang === "en" ? ["€94.80", "€456"] : ["94,80 €", "456 €"]).every(
        (total) => content.includes(total),
      ) ||
      /data-first\b|Lanseerauksen aikana|during (?:the )?launch|under lanseringen|Miten integraattorin tililisenssit lasketaan|How many account licences do integrators need|Hur många kontolicenser behöver en integratör/iu.test(
        page,
      ) ||
      /Ehdotettu hinta|proposed rate|proposed price|föreslagna priset/iu.test(
        content,
      )
    )
      failures.push(
        route + ": check monthly and annual rates and one-time setup fees",
      );
  }
  if (
    !home.includes('href="' + guidePath + '"') ||
    !guide.includes('href="' + root + '#pricing"')
  )
    failures.push(root + ": pricing and guide links must be reciprocal");
  for (const id of ["all-products", "bank-guide", "pricing-contact"]) {
    if (!home.includes(`data-analytics-item-id="${id}"`))
      failures.push(`${lang} homepage needs tracked navigation for ${id}`);
  }
}
if (sitemapText.includes("/preview/")) {
  failures.push("Preview routes must remain outside sitemaps");
}
const demoPath = "preview/bank-demo/index.html";
const demoHtml = readFileSync(join(dist, demoPath), "utf8");
if (!demoHtml.includes('<meta name="robots" content="noindex, nofollow">')) {
  failures.push("Bank demo preview must remain noindex and nofollow");
}
if (demoHtml.includes("example.invalid/statement")) {
  failures.push("Bank demo preview requires its deployed endpoint");
}
for (const file of htmlFiles) {
  if (relative(dist, file).split(sep).join("/").startsWith("preview/"))
    continue;
  if (/href="[^"#]*\/preview\/bank-demo\//u.test(readFileSync(file, "utf8"))) {
    failures.push("Bank demo preview must not be linked from existing pages");
  }
}
for (const guideUrl of simulatorGuideUrls) {
  if (!sitemapText.includes(guideUrl)) {
    failures.push(`Sitemap: missing Bank Simulator URL ${guideUrl}`);
  }
}
for (const productIndexUrl of productIndexUrls) {
  if (!sitemapText.includes(productIndexUrl)) {
    failures.push(`Sitemap: missing product index URL ${productIndexUrl}`);
  }
}
for (const processingApiUrl of processingApiUrls) {
  if (!sitemapText.includes(processingApiUrl)) {
    failures.push(`Sitemap: missing Processing API URL ${processingApiUrl}`);
  }
}
if (sitemapText.includes("/data-api/")) {
  failures.push("Sitemap: retired Banking Data API route remains public");
}

const astroConfigSource = readFileSync(join(root, "astro.config.mjs"), "utf8");
if (!astroConfigSource.includes("getDraftCatalogPaths")) {
  failures.push("Sitemap exclusions are not derived from the product registry");
}

const llmsText = readFileSync(join(dist, "llms.txt"), "utf8");
if (llmsText.includes("github.com/dforsber/isecure-ts-client")) {
  failures.push(
    "llms.txt still links to the retired TypeScript SDK repository",
  );
}
if (!llmsText.includes("github.com/isecurefi/isecure-ts-client")) {
  failures.push(
    "llms.txt does not link to the official TypeScript SDK repository",
  );
}
if (!llmsText.includes("https://www.isecure.fi/en/bank-simulator/")) {
  failures.push("llms.txt does not link to the Bank Simulator guide");
}
if (!llmsText.includes("https://www.isecure.fi/en/products/")) {
  failures.push("llms.txt does not link to the product index");
}
if (!llmsText.includes("https://www.isecure.fi/en/processing-api/")) {
  failures.push("llms.txt does not link to the Processing API guide");
}
for (const requiredAccessStatement of [
  "Test-environment enrollment",
  "Beta payment preparation",
  "registration, a paid subscription, and an access request are required",
]) {
  if (!llmsText.includes(requiredAccessStatement)) {
    failures.push(
      `llms.txt is missing product stage or access: ${requiredAccessStatement}`,
    );
  }
}
if (/gpgtest|Banking Data API|\/data-api\//iu.test(llmsText)) {
  failures.push("llms.txt exposes an internal or retired API name");
}

for (const [kind, count] of [
  ["processing", 29],
  ["bank-simulator", 23],
]) {
  const route = `apis/${kind}`;
  const html = readFileSync(join(dist, route, "index.html"), "utf8");
  const spec = JSON.parse(
    readFileSync(join(dist, route, "openapi.json"), "utf8"),
  );
  if (
    !html.includes(`https://www.isecure.fi/${route}/`) ||
    !html.includes('data-renderer="scalar"') ||
    !html.includes('data-reference-only="true"')
  )
    failures.push(`${route}: canonical reference renderer missing`);
  if (spec.openapi !== "3.0.3" || Object.keys(spec.paths).length !== count)
    failures.push(`${route}: incorrect published OpenAPI contract`);
  for (const locale of ["", "en/", "se/"]) {
    const product = kind === "processing" ? "processing-api" : "bank-simulator";
    if (
      !readFileSync(join(dist, locale, product, "index.html"), "utf8").includes(
        `href="/${route}/"`,
      )
    )
      failures.push(`${locale}${product}: API reference link missing`);
  }
}

const docsPath = join(dist, "wsapi_v2", "index.html");
const docs = readFileSync(docsPath, "utf8");
const docsSource = readFileSync(
  join(root, "src", "components", "ApiReferenceScript.astro"),
  "utf8",
);
const packageManifest = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
);
const dependencyLock = readFileSync(join(root, "yarn.lock"), "utf8");
const expectedOperations = 51; // 37 existing operations plus 14 read/setup provider operations.
const rendererVersion =
  packageManifest.dependencies?.["@scalar/api-reference"] ?? "";
if (!/^\d+\.\d+\.\d+$/.test(rendererVersion)) {
  failures.push("API docs: Scalar must be pinned to an exact version");
}
if (/@redocly\//i.test(dependencyLock) || /redoc@npm:/i.test(dependencyLock)) {
  failures.push("API docs: Redoc/Redocly dependency remains in yarn.lock");
}
if (/jquery(?:-2\.1\.4)?|code\.jquery\.com/i.test(docs)) {
  failures.push("API docs: obsolete jQuery runtime is present");
}
if (/swagger-ui(?:-es-bundle|-dist)?/i.test(docs)) {
  failures.push("API docs: retired Swagger UI renderer is present");
}
if (/redoc(?:ly|\.standalone|\b)/i.test(docs)) {
  failures.push("API docs: retired Redoc/Redocly renderer is present");
}
if (!docs.includes('id="api-reference"')) {
  failures.push("API docs: API reference container is missing");
}
if (!docs.includes('data-renderer="scalar"')) {
  failures.push("API docs: self-hosted Scalar renderer marker is missing");
}
if (!docs.includes('data-reference-only="true"')) {
  failures.push("API docs: reference-only safety marker is missing");
}
if (/docs-header|environment-bar|docs-footer/.test(docs)) {
  failures.push("API docs: obsolete custom top or bottom chrome is present");
}
for (const [setting, pattern] of [
  ["API client", /hideClientButton:\s*true/],
  ["test request", /hideTestRequestButton:\s*true/],
  ["agent", /agent:\s*{[\s\S]*?disabled:\s*true/],
  ["MCP", /mcp:\s*{[\s\S]*?disabled:\s*true/],
  ["telemetry", /telemetry:\s*false/],
  ["remote fonts", /withDefaultFonts:\s*false/],
  ["developer tools", /showDeveloperTools:\s*"never"/],
  ["light/dark theme toggle", /hideDarkModeToggle:\s*false/],
]) {
  if (!pattern.test(docsSource)) {
    failures.push(`API docs: ${setting} is not explicitly disabled`);
  }
}
if (/forceDarkModeState:/.test(docsSource)) {
  failures.push("API docs: theme is forced instead of user-selectable");
}

const rawSpec = JSON.parse(readFileSync(join(dist, "wsapi_v2.json"), "utf8"));
if (rawSpec.info["x-logo"]?.url !== "https://www.isecure.fi" + wordmark) {
  failures.push("File Exchange reference must use the website wordmark");
}
const publishedApiReferences = [
  ["/wsapi_v2/", rawSpec],
  ...["processing", "bank-simulator"].map((kind) => [
    `/apis/${kind}/`,
    JSON.parse(readFileSync(join(dist, "apis", kind, "openapi.json"), "utf8")),
  ]),
];
// Inspect the HTML before JavaScript runs, against the final public contracts.
for (const [route, spec] of [
  ...publishedApiReferences,
  [
    "/apis/pgp-policy/",
    JSON.parse(
      readFileSync(join(dist, "apis/pgp-policy/openapi.json"), "utf8"),
    ),
  ],
]) {
  const html = readFileSync(join(dist, route, "index.html"), "utf8").replace(
    /<noscript[\s\S]*?<\/noscript>/gi,
    "",
  );
  const anchors = [...html.matchAll(/<li id="operation\/([^"]+)"/g)].map(
    (match) => match[1],
  );
  const expected = Object.values(spec.paths)
    .flatMap(Object.values)
    .map((op) => op?.operationId)
    .filter(Boolean);
  if (
    !html.includes("<h1") ||
    anchors.length !== expected.length ||
    expected.some((id) => !anchors.includes(id))
  )
    failures.push(
      `${route}: static operation index does not match the public API`,
    );
  if (route === "/wsapi_v2/" && !html.includes('href="/apis/pgp-policy/"'))
    failures.push("File Exchange reference has no HTML link to the PGP guide");
}

for (const [route, spec] of publishedApiReferences) {
  for (const [otherRoute] of publishedApiReferences) {
    if (
      otherRoute !== route &&
      !spec.info.description.includes(`https://www.isecure.fi${otherRoute}`)
    )
      failures.push(`${route}: missing reciprocal API reference ${otherRoute}`);
  }
  for (const match of JSON.stringify(spec).matchAll(
    /https:\/\/www\.isecure\.fi(\/wsapi_v2\/|\/apis\/(?:processing|bank-simulator)\/)#operation\/([A-Za-z0-9_.-]+)/g,
  )) {
    const target = publishedApiReferences.find(
      ([path]) => path === match[1],
    )?.[1];
    const operations = Object.values(target?.paths ?? {})
      .flatMap((item) => Object.values(item))
      .map((operation) => operation.operationId);
    if (!operations.includes(match[2]))
      failures.push(`${route}: broken operation link ${match[0]}`);
  }
}

const hasLiteralNewline = (value) =>
  typeof value === "string"
    ? value.includes("\\n")
    : Object.values(value ?? {}).some(hasLiteralNewline);
if (hasLiteralNewline(rawSpec)) {
  failures.push("Published OpenAPI document contains double-escaped newlines");
}
for (const [path, pathItem] of Object.entries(rawSpec.paths ?? {})) {
  for (const [method, operation] of Object.entries(pathItem)) {
    const bank = operation?.parameters?.find((p) => p.name === "Bank");
    if (
      bank &&
      !path.startsWith("/pgp/") &&
      !bank.description?.includes("`omasp`")
    ) {
      failures.push(
        `${method.toUpperCase()} ${path}: Bank parameter omits omasp`,
      );
    }
  }
}
const sourceMetadata = JSON.parse(
  readFileSync(join(root, "src/data/wsapi_v2.source.json"), "utf8"),
);
const expectedVersionedSpecUrl = `/wsapi_v2.json?revision=${sourceMetadata.commit}`;
if (!docs.includes(`data-spec-url="${expectedVersionedSpecUrl}"`)) {
  failures.push(
    "API docs: OpenAPI fetch URL is not pinned to its source revision",
  );
}
if (rawSpec.info?.termsOfService !== "https://www.isecure.fi/ws-api-terms/") {
  failures.push("Published OpenAPI document has the wrong Terms URL");
}
if (rawSpec.info?.contact?.email !== "support@isecure.fi") {
  failures.push("Published OpenAPI document has the wrong support email");
}
const typescriptSdkUrl = "https://github.com/isecurefi/isecure-ts-client";
if (rawSpec.externalDocs?.url !== typescriptSdkUrl) {
  failures.push("Published OpenAPI document has the wrong TypeScript SDK URL");
}
if (!rawSpec.info?.description?.includes(typescriptSdkUrl)) {
  failures.push("API introduction does not link to the TypeScript SDK");
}
if (rawSpec.info?.description?.includes("dforsber/isecure-ts-client")) {
  failures.push("API introduction still links to the retired SDK repository");
}
let previousIntroductionHeadingLevel = 1;
for (const match of rawSpec.info?.description?.matchAll(
  /^(#{1,6})\s+(.+)$/gmu,
) ?? []) {
  const [, markers = "", heading = ""] = match;
  if (markers.length > previousIntroductionHeadingLevel + 1) {
    failures.push(
      `API introduction heading jumps from H${previousIntroductionHeadingLevel} to H${markers.length}: ${heading}`,
    );
  }
  previousIntroductionHeadingLevel = markers.length;
}
if (
  !rawSpec.info?.description?.includes(
    "https://www.isecure.fi/en/bank-simulator/",
  ) ||
  !rawSpec.info?.description?.includes("https://ws-api.test.isecure.fi/v2") ||
  !rawSpec.info?.description?.includes("`simulator`")
) {
  failures.push(
    "API introduction is missing the test-only Bank Simulator documentation",
  );
}

const httpMethods = new Set([
  "delete",
  "get",
  "head",
  "options",
  "patch",
  "post",
  "put",
]);
const publishedOperations = Object.values(rawSpec.paths).flatMap((pathItem) =>
  Object.entries(pathItem)
    .filter(
      ([method, operation]) =>
        httpMethods.has(method) && operation?.operationId,
    )
    .map(([, operation]) => operation),
);
if (publishedOperations.length !== expectedOperations) {
  failures.push(
    `API docs: expected ${expectedOperations} published operations, found ${publishedOperations.length}`,
  );
}
for (const operation of publishedOperations) {
  const typescriptSample = (operation["x-code-samples"] ?? []).find(
    (sample) => sample.lang === "TypeScript",
  );
  if (
    !typescriptSample?.source?.includes("client.") ||
    typescriptSample.label !== "Official TypeScript SDK"
  ) {
    failures.push(
      `API docs: ${operation.operationId} has no official TypeScript SDK sample`,
    );
  }
}

// Provider setup must remain distinct from bank certificate enrollment and expose no file writes.
for (const provider of ["maventa", "mobilepay"]) {
  const expected = {
    [`/certs/${provider}`]: ["post"],
    [`/files/${provider}`]: ["get"],
    [`/files/${provider}/{FileType}/{FileReference}`]: ["get"],
    [`/providers/${provider}/check`]: ["get"],
    [`/providers/${provider}/connection`]: ["delete", "get", "put"],
  };
  for (const [path, methods] of Object.entries(expected)) {
    const actual = Object.keys(rawSpec.paths[path] ?? {})
      .filter((m) => httpMethods.has(m))
      .sort();
    if (JSON.stringify(actual) !== JSON.stringify(methods))
      failures.push(`Provider operation scope differs: ${path}`);
    for (const method of methods) {
      const op = rawSpec.paths[path]?.[method];
      if (
        JSON.stringify(op?.security) !==
        JSON.stringify([{ "X-Api-Key": [], Authorizer: [] }])
      )
        failures.push(`Provider authentication differs: ${method} ${path}`);
      if (!op?.tags?.includes("Providers"))
        failures.push(
          `Provider setup is missing from its own navigation: ${path}`,
        );
    }
  }
  if (
    !rawSpec.paths[`/certs/${provider}`].post.description.includes(
      "not a bank activation PIN",
    )
  )
    failures.push(`Provider compatibility enrollment is unclear: ${provider}`);
}
if (
  !rawSpec.info.description.includes(
    "Provider setup is not bank certificate enrollment",
  )
)
  failures.push("Provider setup comparison is missing");

const tagGroups = rawSpec["x-tagGroups"] ?? [];
const groupedTags = new Set(tagGroups.flatMap((group) => group.tags ?? []));
for (const requiredTag of [
  "Session",
  "Files",
  "Account",
  "Certs",
  "Pgp",
  "Integrator",
  "Providers",
  "Audit",
  "Schemas",
]) {
  if (!groupedTags.has(requiredTag)) {
    failures.push(`API docs: ${requiredTag} is missing from left navigation`);
  }
}
const rawSpecText = JSON.stringify(rawSpec);
for (const unsafeExample of [
  "Dan Forsberg",
  "+358404835507",
  "hzYAVO9Sg98nsNh81M84O2kyXVy6K1xwHD8",
  "4vN6hGHrav31smM0Ha1k15MDlZKOEGn43UToWTt2",
]) {
  if (rawSpecText.includes(unsafeExample)) {
    failures.push(
      `Published OpenAPI document exposes unsafe example: ${unsafeExample}`,
    );
  }
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  console.error(`${failures.length} build verification check(s) failed`);
  process.exitCode = 1;
} else {
  console.log(
    `Build verification passed: ${htmlFiles.length} HTML files, ${expectedOperations} API operations, no broken local targets`,
  );
}
