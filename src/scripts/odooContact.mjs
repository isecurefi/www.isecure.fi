// The fragment carries two public categories only. No cookie, visitor ID or raw URL.
const app =
  /^(?:bank_payment|bank_statement|maventa|mobilepay|reconciliation)$/u;
const source = /^(?:page|apps|module)$/u;
export function isOdooContext(value) {
  if (typeof value !== "string" || value.length > 32) return false;
  const [entry, click, extra] = value.split("/");
  return (
    extra === undefined &&
    source.test(entry) &&
    (click === "none" || click === "catalog" || app.test(click))
  );
}
export function odooEntry(url, referrer) {
  try {
    if (new URL(referrer).origin === "https://apps.odoo.com") return "apps";
  } catch {
    /* No referrer supplied. */
  }
  const id = url.searchParams.get("app") ?? "";
  return id.startsWith("isecure_") && app.test(id.slice(8)) ? "module" : "page";
}
export function setupOdooLinks() {
  const entry = odooEntry(new URL(location.href), document.referrer);
  const links = [...document.querySelectorAll('a[href$="#contact"]')].filter(
    (a) =>
      a.origin === location.origin && /^\/(?:en\/|se\/)?$/u.test(a.pathname),
  );
  const update = (click) => {
    if (!isOdooContext(entry + "/" + click)) return;
    for (const a of links) a.hash = "contact:odoo:" + entry + "/" + click;
  };
  update("none");
  const capture = (event) => {
    if (event.type === "auxclick" && event.button !== 1) return;
    const link = event.target.closest?.(
      ".odoo-page a[data-analytics-content-type]",
    );
    if (link?.dataset.analyticsContentType === "odoo_app")
      update(link.dataset.analyticsItemId);
    if (link?.dataset.analyticsContentType === "odoo_catalog")
      update("catalog");
  };
  document.addEventListener("click", capture);
  document.addEventListener("auxclick", capture);
}
export function contactContext(hash) {
  const prefix = "#contact:odoo:";
  const value = hash.slice(prefix.length);
  return hash.startsWith(prefix) && isOdooContext(value) ? value : undefined;
}
