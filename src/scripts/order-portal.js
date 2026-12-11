// The production portal uses server-owned prices and HttpOnly sessions. No customer
// details, login codes or session credentials are kept in browser storage.
import QRCode from "qrcode";
import { paymentQrPayload } from "../../scripts/order-preview/invoice.mjs";
const root = document.querySelector("[data-order-connected]");
if (root) startPortal(root);
export function escape(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
const money = (n) =>
  new Intl.NumberFormat("fi-FI", { style: "currency", currency: "EUR" }).format(
    n / 100,
  );
function startPortal(root) {
  const $ = (selector) => root.querySelector(selector);
  let offer,
    user,
    challenge,
    pending,
    key = sessionStorage.getItem("isecure-order-submission"),
    widget,
    captcha = "",
    busy = false;
  let selected = /^#order=([a-f0-9]{64})$/.exec(location.hash)?.[1];
  const notice = (text = "", error = false) => {
    $("#notice").textContent = text;
    $("#notice").className = error ? "error" : "";
  };
  async function api(path, body, headers = {}) {
    const response = await fetch(root.dataset.api + path, {
      method: body === undefined ? "GET" : "POST",
      credentials: "include",
      cache: "no-store",
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }).catch(() => {
      throw new Error(
        "Yhteys tilauspalveluun ei onnistunut. Päivitä sivu ja yritä uudelleen.",
      );
    });
    const data = await response.json();
    if (!response.ok)
      throw Object.assign(
        new Error(data.error || "Palvelu ei vastannut. Yritä uudelleen."),
        { status: response.status },
      );
    return data;
  }
  async function run(button, fn) {
    if (busy) return;
    busy = true;
    if (button) button.disabled = true;
    try {
      await fn();
    } catch (e) {
      notice(e.message, true);
    } finally {
      busy = false;
      if (button) button.disabled = false;
      syncCode();
    }
  }
  function syncCode() {
    $("#code-form button").disabled = busy || !captcha;
  }
  function view(name) {
    $("#confirmation").hidden = true;
    for (const section of root.querySelectorAll("[data-order-view]"))
      section.hidden = section.id !== `${name}-view`;
    for (const button of root.querySelectorAll("[data-view]")) {
      const active = button.dataset.view === name;
      button.classList.toggle("is-primary", active);
      button.classList.toggle("is-secondary", !active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
  }
  function signedIn() {
    $("#code-form").hidden = !!user;
    $("#login-form").hidden = true;
    $("#turnstile-widget").hidden = !!user;
    $("#logout").hidden = !user;
    $("#refresh-orders").hidden = !user;
    const email = $("#order-form [name=email]");
    email.readOnly = !!user;
    if (user) email.value = user.email;
  }
  async function loadOrders() {
    const result = await api("/orders");
    $("#portal-orders").innerHTML = result.orders.length
      ? result.orders
          .map(
            (o) =>
              `<button class="ui-button is-secondary" data-open="${escape(o.id)}">${escape(o.company)} · ${escape(o.invoice.number)}</button>`,
          )
          .join(" ")
      : "<p>Ei vielä tilauksia tällä sähköpostilla.</p>";
    if (selected) await loadOrder(selected);
  }
  async function loadOrder(id) {
    const o = await api(`/orders/${id}`);
    selected = id;
    history.replaceState(null, "", `#order=${id}`);
    const d = o.invoice.document;
    $("#order-status").innerHTML =
      `<article class="ui-card"><h2>${escape(o.company)}</h2><p><strong>${o.activation ? "Aktivoitu" : o.payment ? "Odottaa aktivointia" : o.pdfKey ? "Lasku valmis – odottaa maksua" : "Lasku valmistuu"}</strong></p><p>Pankkisimulaattori · 3 kuukautta aktivoinnista</p><div class="invoice-layout"><div><h3>Lasku ${escape(d.number)}</h3><dl class="facts"><div><dt>Yhteensä</dt><dd>${money(d.totalCents)}</dd></div><div><dt>Saaja</dt><dd>${escape(d.seller.name)}</dd></div><div><dt>IBAN</dt><dd>${escape(d.seller.iban)}</dd></div><div><dt>Viite</dt><dd>${escape(d.reference)}</dd></div><div><dt>Eräpäivä</dt><dd>${escape(d.dueDate.split("-").reverse().join("."))}</dd></div></dl><button class="ui-button is-secondary" data-download="${id}" ${o.pdfKey ? "" : "disabled"}>Lataa lasku PDF</button></div><div><canvas id="payment-qr" aria-label="Laskun maksutiedot QR-koodina"></canvas><p class="muted small">QR esitäyttää maksutiedot tuetuissa pankkisovelluksissa.</p></div></div><p>Vahvistamme maksun ja aktivoinnin erikseen. Maksua ei vahvisteta tällä sivulla.</p>${d.preview ? '<p class="error">Testilasku. Älä maksa tätä laskua.</p>' : ""}</article>`;
    const qr = paymentQrPayload(d);
    await QRCode.toCanvas($("#payment-qr"), qr, {
      width: 220,
      margin: 4,
      errorCorrectionLevel: "M",
    });
  }
  for (const button of root.querySelectorAll("[data-view]"))
    button.addEventListener("click", () =>
      run(button, async () => {
        view(button.dataset.view);
        if (button.dataset.view === "status" && user) await loadOrders();
      }),
    );
  $("#code-form").addEventListener("submit", (event) => {
    event.preventDefault();
    run(event.submitter, async () => {
      const email = new FormData(event.currentTarget).get("email");
      try {
        challenge = (
          await api("/auth/code", { email, turnstileToken: captcha })
        ).challenge;
        $("#login-form").hidden = false;
        $("#login-form input").focus();
        notice("Koodi lähetetty sähköpostiisi.");
      } finally {
        captcha = "";
        window.turnstile?.reset(widget);
      }
    });
  });
  $("#login-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    run(event.submitter, async () => {
      await api("/auth/login", {
        challenge,
        code: new FormData(event.currentTarget).get("code"),
      });
      form.reset();
      user = await api("/auth/session");
      signedIn();
      notice("Kirjautuminen onnistui.");
      if (pending) {
        view("order");
        notice("Sähköposti vahvistettu. Jatka tilauksen vahvistukseen.");
      } else await loadOrders();
    });
  });
  $("#order-form").addEventListener("submit", (event) => {
    event.preventDefault();
    run(event.submitter, async () => {
      if (!offer) throw new Error("Odota, että tilauspalvelu on valmis.");
      const details = Object.fromEntries(new FormData(event.currentTarget));
      const next = {
        ...details,
        terms: details.terms === "on",
        offerVersion: offer.version,
        termsVersion: offer.termsVersion,
        source: new URLSearchParams(location.search).get("source") || "direct",
      };
      if (!key) key = crypto.randomUUID();
      pending = next;
      if (!user) {
        view("status");
        $("#code-form [name=email]").value = details.email;
        notice("Vahvista sähköpostisi ennen tilausta.");
        $("#code-form input").focus();
        return;
      }
      $("#order-view").hidden = true;
      $("#confirmation").hidden = false;
      $("#confirmation-details").innerHTML =
        `<p><strong>${escape(details.company)}</strong> · ${escape(details.businessId)}</p><p>${escape(details.address)}<br>Lasku: ${escape(details.billingEmail || user.email)}</p><p>Pankkisimulaattori · 3 kk · <strong>${money(offer.totalCents)} sis. ALV</strong></p>${offer.mode === "test" ? '<p class="error">Testitilaus. Ei maksettavaa eikä palvelun aktivointia.</p>' : ""}`;
      $("#confirm-order").textContent =
        offer.mode === "test"
          ? "Luo testitilaus"
          : `Tilaa · ${money(offer.totalCents)} sis. ALV`;
      $("#confirmation").scrollIntoView({ block: "start", behavior: "smooth" });
    });
  });
  $("#edit-order").addEventListener("click", () => view("order"));
  $("#confirm-order").addEventListener("click", (event) =>
    run(event.currentTarget, async () => {
      sessionStorage.setItem("isecure-order-submission", key);
      const result = await api("/orders", pending, { "idempotency-key": key });
      sessionStorage.removeItem("isecure-order-submission");
      pending = null;
      key = null;
      selected = result.id;
      view("status");
      await loadOrders();
      notice(
        "Tilaus vastaanotettu. Lasku valmistuu hetken kuluttua ja lähetetään sähköpostiin.",
      );
    }),
  );
  $("#refresh-orders").addEventListener("click", (event) =>
    run(event.currentTarget, loadOrders),
  );
  $("#logout").addEventListener("click", (event) =>
    run(event.currentTarget, async () => {
      await api("/auth/logout", {});
      sessionStorage.removeItem("isecure-order-submission");
      user = null;
      selected = null;
      pending = null;
      key = null;
      $("#order-form").reset();
      $("#portal-orders").textContent = "";
      $("#order-status").textContent = "";
      history.replaceState(null, "", location.pathname);
      signedIn();
      notice("Kirjauduit ulos.");
    }),
  );
  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-open], [data-download]");
    if (!button) return;
    run(button, async () => {
      if (button.dataset.open) await loadOrder(button.dataset.open);
      else {
        const { url } = await api(`/orders/${button.dataset.download}/invoice`);
        const parsed = new URL(url);
        if (
          parsed.protocol !== "https:" ||
          !parsed.hostname.endsWith(".amazonaws.com")
        )
          throw new Error("Virheellinen latauslinkki.");
        location.assign(url);
      }
    });
  });
  window.isecureOrderTurnstileReady = () => {
    widget = window.turnstile.render($("#turnstile-widget"), {
      sitekey: root.dataset.sitekey,
      action: "order-login",
      theme: "auto",
      callback: (token) => {
        captcha = token;
        syncCode();
      },
      "expired-callback": () => {
        captcha = "";
        syncCode();
      },
      "error-callback": () => {
        captcha = "";
        syncCode();
        notice(
          "Ihmisen vahvistus ei onnistunut. Päivitä sivu tai ota yhteyttä.",
          true,
        );
      },
    });
  };
  const script = document.createElement("script");
  script.src =
    "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=isecureOrderTurnstileReady&render=explicit";
  script.async = true;
  script.defer = true;
  document.head.append(script);
  view(selected ? "status" : root.dataset.initialView);
  run(null, async () => {
    offer = await api("/offer");
    $("#service-mode").textContent =
      offer.mode === "test"
        ? "Tilauspalvelun käyttöönotto · Vain erikseen sallitut testitilaukset. Älä maksa testilaskuja."
        : "Yritystilaus · PDF-lasku sähköpostiin · Maksuaika 14 päivää";
    try {
      user = await api("/auth/session");
    } catch (e) {
      if (e.status !== 401) throw e;
    }
    signedIn();
    if (user && (selected || root.dataset.initialView === "status"))
      await loadOrders();
  });
}
