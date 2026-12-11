import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createInvoiceSnapshot } from "../order-preview/invoice.mjs";
import { OFFER } from "../order-preview/order-input.mjs";
const url = process.argv[2] || "http://127.0.0.1:4321/tilaa/";
if (new URL(url).hostname !== "127.0.0.1")
  throw new Error("Browser fixtures are restricted to loopback.");
const dir = await mkdtemp(join(tmpdir(), "isecure-order-ui-"));
const order = {
  id: "a".repeat(64),
  company: "Esimerkki <Oy>",
  businessId: "2296336-9",
  name: "Testi",
  address: "Testikatu 1, Helsinki",
  email: "buyer@example.com",
  billingEmail: "buyer@example.com",
  reference: "201606091746",
  offer: OFFER,
  payment: null,
  activation: null,
  pdfKey: "test.pdf",
  invoice: { number: "TEST-1", issuedAt: "2026-12-11", dueAt: "2026-12-25" },
};
order.invoice.document = createInvoiceSnapshot(order, order.invoice);
try {
  await writeFile(
    join(dir, "mock.js"),
    `(() => {
    const order = ${JSON.stringify(order)};
    window.uiEvidence = { created: 0, authenticated: false };
    const original = window.fetch;
    window.fetch = async (url, options={}) => {
      if (!String(url).startsWith('https://orders-')) return original(url, options);
      const path = new URL(url).pathname;
      const result = (data,status=200) => Promise.resolve(new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}}));
      if (path === '/offer') return result({...${JSON.stringify(OFFER)},version:'v1',termsVersion:'t1',mode:'test'});
      if (path === '/auth/session') return window.uiEvidence.authenticated ? result({email:'buyer@example.com'}) : result({error:'Kirjaudu'},401);
      if (path === '/auth/code') return result({challenge:'b'.repeat(64)});
      if (path === '/auth/login') { window.uiEvidence.authenticated=true; return result({}); }
      if (path === '/auth/logout') { window.uiEvidence.authenticated=false; return result({}); }
      if (path === '/orders' && options.method === 'POST') { window.uiEvidence.created++; return result(order,201); }
      if (path === '/orders') return result({orders:window.uiEvidence.created ? [order] : []});
      if (path === '/orders/'+order.id) return result(order);
      return result({error:'Unknown mock path'},404);
    };
    const append = Node.prototype.appendChild;
    const appendMany = Element.prototype.append;
    Element.prototype.append = function(...nodes) {
      if (nodes.length === 1 && nodes[0].tagName === "SCRIPT" && nodes[0].src.includes("challenges.cloudflare.com")) return this.appendChild(nodes[0]);
      return appendMany.apply(this, nodes);
    };
    Node.prototype.appendChild = function(node) {
      if (node.tagName === 'SCRIPT' && node.src.includes('challenges.cloudflare.com')) {
        window.turnstile = {render:(_node,opts)=>{setTimeout(()=>opts.callback('local-mock-only'),0);return 'mock';},reset:()=>{}};
        queueMicrotask(()=>window.isecureOrderTurnstileReady()); return node;
      }
      return append.call(this,node);
    };
  })();`,
  );
  await writeFile(
    join(dir, "actions.js"),
    `(async () => {
    const $ = s=>document.querySelector(s);
    const wait = async fn=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,25));}throw new Error('UI timeout: '+fn.toString());};
    const submit = id=>$(id).requestSubmit($(id+' button[type=submit]'));
    await wait(()=>$('#service-mode').textContent.includes('Vain'));
    const values={company:'Esimerkki <Oy>',businessId:'2296336-9',name:'Testi',email:'buyer@example.com',address:'Testikatu 1, Helsinki'};
    for(const [name,value] of Object.entries(values)) $('#order-form [name='+name+']').value=value;
    $('#order-form [name=terms]').checked=true;
    submit('#order-form'); await wait(()=>!$('#status-view').hidden);
    if(window.uiEvidence.created!==0)throw new Error('Order before verification');
    await wait(()=>!$('#code-form button').disabled); submit('#code-form'); await wait(()=>!$('#login-form').hidden);
    $('#login-form input').value='123456'; submit('#login-form'); await wait(()=>!$('#order-view').hidden);
    if(window.uiEvidence.created!==0)throw new Error('Login placed an order');
    submit('#order-form'); await wait(()=>!$('#confirmation').hidden);
    if(window.uiEvidence.created!==0)throw new Error('No explicit final confirmation');
    $('#confirm-order').click(); $('#confirm-order').click();
    await wait(()=>$('#order-status').textContent.includes('TEST-1'));
    if(window.uiEvidence.created!==1)throw new Error('Duplicate order');
    if($('#order-status oy'))throw new Error('Unescaped customer data');
    if(sessionStorage.getItem('isecure-order-submission'))throw new Error('Completed submission key retained');
    $('#logout').click(); await wait(()=>$('#order-status').textContent==='');
    return {pass:true,checks:['email verification first','login does not purchase','explicit confirmation','double-click creates once','customer HTML escaped','logout clears order details']};
  })()`,
  );
  const result = execFileSync(
    process.env.MOLI || "/Users/dforsber/.local/bin/moli",
    [
      "fetch",
      url,
      "--document-start-script-file",
      join(dir, "mock.js"),
      "--eval-file",
      join(dir, "actions.js"),
      "--timeout",
      "15000",
    ],
    { encoding: "utf8" },
  );
  console.log(result);
} finally {
  await rm(dir, { recursive: true, force: true });
}
