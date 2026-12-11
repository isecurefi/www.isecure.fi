const BASE = "/__review/orders";
const $ = (selector) => document.querySelector(selector);
const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
const money = (cents) =>
  new Intl.NumberFormat("fi-FI", { style: "currency", currency: "EUR" }).format(
    cents / 100,
  );
const date = (value) =>
  new Date(value).toLocaleString("fi-FI", {
    dateStyle: "short",
    timeStyle: "short",
  });
const stages = [
  ["submitted", "Tilaus"],
  ["invoiced", "Lasku"],
  ["paid", "Maksu"],
  ["activated", "Aktivointi"],
  ["first_test", "Ensimmäinen testi"],
  ["production_order", "Tuotantotilaus"],
];
let currentOrder = null;
let challengeId;
let guest = JSON.parse(sessionStorage.getItem("order-preview-guest") || "null");
let key = sessionStorage.getItem("order-preview-key") || crypto.randomUUID();
sessionStorage.setItem("order-preview-key", key);

function notice(text = "", error = false) {
  $("#notice").textContent = text;
  $("#notice").className = error ? "error" : "";
}
async function api(path, data, headers = {}) {
  const response = await fetch(`${BASE}/api${path}`, {
    method: data ? "POST" : "GET",
    headers: {
      ...(data ? { "Content-Type": "application/json" } : {}),
      ...(guest ? { "X-Order-Key": guest.key } : {}),
      ...headers,
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  if (!response.ok) {
    const result = await response.json();
    throw new Error(result.error);
  }
  return response.headers.get("content-type")?.includes("application/json")
    ? response.json()
    : response;
}
async function run(fn, button) {
  if (button?.disabled) return;
  if (button) button.disabled = true;
  try {
    await fn();
  } catch (error) {
    notice(error.message, true);
  } finally {
    if (button) button.disabled = false;
  }
}
async function view(name) {
  for (const section of document.querySelectorAll("[data-order-view]"))
    section.hidden = section.id !== `${name}-view`;
  for (const button of document.querySelectorAll("[data-view]")) {
    button.classList.toggle("is-primary", button.dataset.view === name);
    button.classList.toggle("is-secondary", button.dataset.view !== name);
    if (button.dataset.view === name)
      button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  if (name === "status") {
    if (currentOrder || guest) await loadOrder(currentOrder?.id || guest.id);
    else
      $("#order-status").innerHTML =
        '<p class="ui-card muted">Avaa tilaus sähköpostin linkistä tai kirjaudu alla.</p>';
  }
}
function remember(order, guestToken) {
  currentOrder = order;
  guest = { id: order.id, key: guestToken };
  sessionStorage.setItem("order-preview-guest", JSON.stringify(guest));
}
function status(order) {
  if (order.production) return ["Tuotantotilaus kirjattu", "green"];
  if (order.events.some((e) => e.kind === "first_test"))
    return ["Ensimmäinen testi onnistui", "green"];
  if (order.entitlement)
    return Date.parse(order.entitlement.endsAt) <= Date.now()
      ? ["Testijakso päättynyt", ""]
      : ["Simulaattori käytössä", "green"];
  if (order.payment || order.credit) return ["Odottaa aktivointia", "blue"];
  if (order.invoice) return ["Odottaa maksua", ""];
  return ["Odottaa tilauksen tarkistusta", ""];
}
function timeline(order) {
  return `<ol class="timeline">${stages
    .slice(0, 5)
    .map(([stage, label]) => {
      const event = order.events.find((e) => e.kind === stage);
      return `<li class="${event ? "complete" : ""}">${escape(label)}<small>${event ? escape(date(event.at)) : stage === "paid" && order.credit ? "Laskutuslupa, ei maksettu" : "Odottaa"}</small></li>`;
    })
    .join("")}</ol>`;
}
async function loadOrder(id) {
  const { order, invoice } = await api(`/orders/${id}`);
  currentOrder = order;
  const [label, tone] = status(order);
  $("#order-status").innerHTML =
    `<article class="ui-card"><div class="title-row"><div><h2>${escape(order.company)}</h2><p class="muted">Pankkisimulaattori · 3 kuukautta · ${money(order.offer.totalCents)}</p></div><span class="pill ${tone}">${label}</span></div>${timeline(order)}
    ${
      !order.invoice
        ? "<p>Tarkistamme tilauksen ja vahvistamme laskun sekä aloitusajan sähköpostitse.</p>"
        : `
    <div class="invoice-layout"><div><h3>Lasku ${escape(invoice.number)}</h3><dl class="facts"><div><dt>Yhteensä</dt><dd>${money(invoice.totalCents)} <button class="ui-button is-secondary copy" data-copy="${(invoice.totalCents / 100).toFixed(2)}">Kopioi summa</button></dd></div><div><dt>Viite</dt><dd>${escape(invoice.reference)} <button class="ui-button is-secondary copy" data-copy="${escape(invoice.reference)}">Kopioi viite</button></dd></div><div><dt>IBAN</dt><dd>${escape(invoice.seller.iban.match(/.{1,4}/g).join(" "))} <button class="ui-button is-secondary copy" data-copy="${escape(invoice.seller.iban)}">Kopioi</button></dd></div><div><dt>Saaja</dt><dd>${escape(invoice.seller.name)}</dd></div><div><dt>Pankki / BIC</dt><dd>${escape(invoice.seller.bank)} / ${escape(invoice.seller.bic)}</dd></div><div><dt>Eräpäivä</dt><dd>${escape(invoice.dueDate.split("-").reverse().join("."))}</dd></div></dl><button class="ui-button is-secondary" data-pdf="${order.id}">Lataa lasku PDF</button></div><div><img class="qr" id="invoice-qr" alt="Laskun maksutiedot QR-koodina" /><p class="small muted">Maksutiedot pankkisovellukseen.</p></div></div>
    <p class="muted small">Laskulla on ISECuren oikeat maksutiedot. Tämä paikallinen esikatselu ei kirjaa tai lähetä laskua. QR esitäyttää maksutiedot tuetuissa pankkisovelluksissa.</p>`
    }
    ${order.credit && !order.payment ? '<p class="pill blue">Aktivointi sallittu laskulla. Maksua ei ole vahvistettu.</p>' : ""}
    ${order.entitlement ? `<p><strong>Testijakso:</strong> ${escape(date(order.entitlement.startsAt))} – ${escape(date(order.entitlement.endsAt))}. Ei automaattista jatkoa.</p><div class="actions"><a href="/bank-simulator/">Käyttöohjeet →</a><a href="/wsapi_v2/">API-dokumentaatio →</a></div>` : ""}
    ${order.production ? '<p class="pill green">File Exchange -tuotantotilaus kirjattu erikseen. Ei tuotannon maksuvahvistusta.</p>' : ""}</article>`;
  if (order.invoice) {
    const response = await api(`/orders/${id}/qr`);
    const url = URL.createObjectURL(await response.blob());
    const image = $("#invoice-qr");
    image.onload = () => URL.revokeObjectURL(url);
    image.src = url;
  }
}
function portal(orders) {
  $("#portal-orders").innerHTML = orders
    .map(
      (o) =>
        `<button class="ui-button is-secondary order-link" data-open="${o.id}">${escape(o.company)} · ${escape(date(o.createdAt))}</button>`,
    )
    .join("");
  $("#logout").hidden = false;
}
document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.view) {
    notice();
    run(() => view(button.dataset.view));
  }
  if (button.dataset.open) run(() => loadOrder(button.dataset.open));
  if (button.dataset.copy)
    run(async () => {
      await navigator.clipboard.writeText(button.dataset.copy);
      notice("Kopioitu. Maksutiedot kopioitu laskulta.");
    });
  if (button.dataset.pdf)
    run(async () => {
      const response = await api(`/orders/${button.dataset.pdf}/invoice`);
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `ISECure-lasku-${currentOrder.reference}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }, button);
});
$("#billing").addEventListener("change", () => {
  const show = $("#billing").value === "einvoice";
  $("#einvoice-fields").hidden = !show;
  for (const input of $("#einvoice-fields").querySelectorAll("input"))
    input.required = show;
});
$("#fill-demo").addEventListener("click", () => {
  const values = {
    company: "Esimerkki Integraatiot Oy",
    businessId: "1234567-1",
    name: "Demo Kehittäjä",
    email: "developer@example.test",
    billingEmail: "billing@example.test",
    address: "Testikatu 1, 00100 Helsinki, Suomi",
    accountEmail: "developer@example.test",
  };
  for (const [name, value] of Object.entries(values))
    $("#order-form").elements[name].value = value;
});
$("#order-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  run(async () => {
    const input = Object.fromEntries(new FormData(form));
    input.terms = form.elements.terms.checked;
    input.source =
      new URL(location.href).searchParams.get("source") || "direct";
    const result = await api("/orders", input, { "Idempotency-Key": key });
    remember(result.order, result.guestToken);
    key = crypto.randomUUID();
    sessionStorage.setItem("order-preview-key", key);
    form.reset();
    $("#billing").dispatchEvent(new Event("change"));
    await view("status");
    notice("Tilaus vastaanotettu. Näet tilauksen tilanteen tällä sivulla.");
    window.scrollTo({ top: 0 });
  }, form.querySelector("button[type=submit]"));
});
$("#code-form").addEventListener("submit", (event) => {
  event.preventDefault();
  run(async () => {
    const result = await api("/code", {
      email: event.target.elements.email.value,
    });
    challengeId = result.challengeId;
    $("#login-form").hidden = false;
    notice(result.message);
  }, event.target.querySelector("button"));
});
$("#login-form").addEventListener("submit", (event) => {
  event.preventDefault();
  run(async () => {
    const result = await api("/login", {
      challengeId,
      code: event.target.elements.code.value,
    });
    portal(result.orders);
    event.target.reset();
    event.target.hidden = true;
    notice("Kirjauduit tilausten katseluun.");
  }, event.target.querySelector("button"));
});
$("#logout").addEventListener("click", () =>
  run(async () => {
    await api("/logout", {});
    guest = null;
    currentOrder = null;
    sessionStorage.removeItem("order-preview-guest");
    $("#portal-orders").replaceChildren();
    $("#logout").hidden = true;
    await view("status");
    notice("Kirjauduit ulos.");
  }),
);
async function fragment() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.get("order") && params.get("key")) {
    guest = { id: params.get("order"), key: params.get("key") };
    sessionStorage.setItem("order-preview-guest", JSON.stringify(guest));
    currentOrder = null;
    history.replaceState(null, "", location.pathname);
    await view("status");
  }
}
window.addEventListener("hashchange", () => run(fragment));
run(async () => {
  await fragment();
  try {
    portal((await api("/portal")).orders);
  } catch {
    /* No previous local session. */
  }
});
