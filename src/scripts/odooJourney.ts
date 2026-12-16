// Aggregate, opt-in attribution. A return link is a client signal, never proof
// of account ownership. Keep all URLs, identifiers and free text out of events.
const key = "isecure.odoo.referral.v1";
const lifetime = 30 * 24 * 60 * 60 * 1000;
const moduleName =
  /^isecure_(?:bank_statement|bank_payment|maventa|mobilepay|reconciliation)$/u;
type Source = "odoo_apps" | "odoo_module";
interface Referral {
  source: Source;
  app: string;
  started: number;
  live?: boolean;
  simulator?: boolean;
}

interface JourneyEvent {
  event: "sign_up" | "odoo_simulator_signup" | "odoo_referral";
  source: Source;
  app: string;
}

export function recordJourney(
  url: URL,
  referrer: string,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
  now: number,
): JourneyEvent | undefined {
  const signup =
    url.hash === "#registered-live"
      ? "live"
      : url.hash === "#registered-simulator"
        ? "simulator"
        : undefined;
  let previous: Referral | undefined;
  try {
    previous = JSON.parse(storage.getItem(key) || "null") as
      Referral | undefined;
  } catch {
    // Invalid local state must not turn a return into a conversion.
  }
  if (
    previous &&
    (!Number.isSafeInteger(previous.started) ||
      previous.started > now ||
      now - previous.started >= lifetime ||
      !["odoo_apps", "odoo_module"].includes(previous.source) ||
      typeof previous.app !== "string" ||
      !(previous.app === "unknown" || moduleName.test(previous.app)))
  ) {
    storage.removeItem(key);
    previous = undefined;
  }
  if (signup) {
    if (!previous || previous[signup] || url.search) return;
    previous[signup] = true;
    storage.setItem(key, JSON.stringify(previous));
    return {
      event: signup === "live" ? "sign_up" : "odoo_simulator_signup",
      source: previous.source,
      app: previous.app,
    };
  }
  if (previous) return; // One first touch per 30-day window, including language switches.
  const app = url.searchParams.get("app") ?? "";
  let marketplace = false;
  try {
    marketplace = new URL(referrer).origin === "https://apps.odoo.com";
  } catch {
    // Installed apps can open the link without a referrer.
  }
  if (!marketplace && !moduleName.test(app)) return;
  const visit: Referral = {
    source: marketplace ? "odoo_apps" : "odoo_module",
    app: moduleName.test(app) ? app : "unknown",
    started: now,
  };
  storage.setItem(key, JSON.stringify(visit));
  return { event: "odoo_referral", source: visit.source, app: visit.app };
}

export function trackOdooJourney(): void {
  const url = new URL(window.location.href);
  if (["#registered-live", "#registered-simulator"].includes(url.hash)) {
    window.history.replaceState(
      window.history.state,
      "",
      url.pathname + "#setup",
    );
    document.getElementById("setup")?.scrollIntoView();
  }
  if (typeof window.gtag !== "function") return;
  try {
    const event = recordJourney(
      url,
      document.referrer,
      window.localStorage,
      Date.now(),
    );
    if (!event) return;
    window.gtag("event", event.event, {
      source_surface: event.source,
      item_id: event.app,
      method: "odoo",
      language: document.body.dataset.analyticsLanguage,
      page_path: url.pathname,
    });
  } catch {
    // Attribution is optional. Refusing browser storage cannot block the guide.
  }
}
