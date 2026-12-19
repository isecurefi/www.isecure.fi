import type { Lang } from "../types";
import { type apps, odoo } from "./odoo";

type AppKey = (typeof apps)[number]["key"];
type Example = {
  key: AppKey;
  title: string;
  description: string;
  rows: [string, number][];
};
type FlowCopy = { examples: Example[] } & Record<
  | "lead"
  | "open"
  | "close"
  | "example"
  | "free"
  | "next"
  | "title"
  | "services"
  | "first"
  | "setup"
  | "yearly"
  | "contact"
  | "trial"
  | "price"
  | "separate"
  | "terms"
  | "usage"
  | "access"
  | "count"
  | "less"
  | "more"
  | "allApps"
  | "store",
  string
>;
export function odooFlow(lang: Lang): FlowCopy {
  const t = (fi: string, en: string, se: string): string =>
    ({ fi, en, se })[lang];
  const debit = t("Veloitus", "Debit", "Debitering");
  const bill = t("Ostolasku", "Bill total", "Fakturabelopp");
  const amount = 125.5;
  const examples: Example[] = [
    {
      key: "maventa",
      title: t("Tarkista lasku", "Review the bill", "Granska fakturan"),
      description: t(
        "Tuo ostolasku luonnoksena Maventasta ja tarkista ALV.",
        "Import the draft from Maventa and check the VAT.",
        "Importera utkastet från Maventa och kontrollera momsen.",
      ),
      rows: [
        [t("Veroton hinta", "Net amount", "Nettobelopp"), 100],
        [t("ALV", "VAT", "Moms"), 25.5],
        [bill, amount],
      ],
    },
    {
      key: "bank_payment",
      title: t("Hyväksy maksu", "Approve payment", "Godkänn betalningen"),
      description: t(
        "Luo maksuaineisto, allekirjoita se ja lähetä pankkiin.",
        "Create the payment file, sign it and send it to the bank.",
        "Skapa betalningsfilen, signera och skicka den till banken.",
      ),
      rows: [
        [bill, amount],
        [t("Maksettu aiemmin", "Already paid", "Redan betalt"), 0],
        [t("Maksettavaa", "To pay", "Att betala"), amount],
      ],
    },
    {
      key: "bank_statement",
      title: t("Hae tiliote", "Get the statement", "Hämta kontoutdraget"),
      description: t(
        "Tarkista pankin palaute ja etsi veloitus tiliotteelta.",
        "Check the bank’s response and find the debit on your statement.",
        "Kontrollera bankens svar och hitta debiteringen på kontoutdraget.",
      ),
      rows: [
        [t("Alkusaldo", "Opening balance", "Ingående saldo"), 1000],
        [debit, -amount],
        [t("Loppusaldo", "Closing balance", "Utgående saldo"), 1000 - amount],
      ],
    },
    {
      key: "reconciliation",
      title: t("Täsmäytä", "Reconcile", "Stäm av"),
      description: t(
        "Kohdista veloitus kirjattuun maksuun ja tarkista erotus.",
        "Match the debit to the posted payment and check the difference.",
        "Matcha debiteringen mot den bokförda betalningen och kontrollera differensen.",
      ),
      rows: [
        [t("Maksu", "Payment", "Betalning"), amount],
        [debit, -amount],
        [t("Erotus", "Difference", "Differens"), 0],
      ],
    },
    {
      key: "mobilepay",
      title: t(
        "MobilePay-tilitykset",
        "MobilePay payouts",
        "MobilePay-utbetalningar",
      ),
      description: odoo[lang].cards.mobilepay.description,
      rows: [
        [t("Myynti", "Sales", "Försäljning"), 150],
        [t("Palautukset", "Refunds", "Returer"), -20],
        [t("Kulut", "Fees", "Avgifter"), -4.5],
        [t("Tilitys", "Payout", "Utbetalning"), 125.5],
      ],
    },
  ];
  return {
    examples,
    lead: t(
      "Odoo on ohjelmisto, jolla hoidat myynnin, laskutuksen ja kirjanpidon. Katso, miten 125,50 euron ostolasku etenee Maventasta maksuun ja täsmäytykseen.",
      "Odoo is business software for sales, invoicing and accounting. Follow a €125.50 bill from Maventa through payment and reconciliation.",
      "Odoo är ett program för försäljning, fakturering och bokföring. Följ en faktura på 125,50 € från Maventa till betalning och avstämning.",
    ),
    open: t(
      "Avaa sovelluksen esimerkkikuva",
      "View app example",
      "Visa exempelbild",
    ),
    close: t("Sulje", "Close", "Stäng"),
    example: t("Erillinen esimerkki", "Separate example", "Separat exempel"),
    free: t(
      "Kaikki viisi Odoo-sovellusta ovat maksuttomia. Maksat yhteydestä pankkitilien määrän mukaan.",
      "All five Odoo apps are free. The connection fee depends on how many bank accounts your company connects.",
      "Alla fem Odoo-appar är kostnadsfria. Priset för bankförbindelsen beror på hur många konton ditt företag ansluter.",
    ),
    next: t("Seuraava vaihe", "Next step", "Nästa steg"),
    title: t(
      "Ostolaskusta täsmäytykseen Odoossa",
      "From supplier bill to reconciliation in Odoo",
      "Från leverantörsfaktura till avstämning i Odoo",
    ),
    services: t(
      "Pankkiyhteydet, Maventan laskutiedot ja Vipps MobilePayn tilitysraportit sisältyvät tilaukseen.",
      "The subscription covers bank connections, Maventa invoice data and Vipps MobilePay payout reports.",
      "Bankförbindelser, fakturauppgifter från Maventa och avräkningsrapporter från Vipps MobilePay ingår.",
    ),
    first: t("Ensimmäinen vuosi", "First year", "Första året"),
    setup: t(
      "Yrityskohtainen avausmaksu",
      "One-time setup per company",
      "Startavgift per företag",
    ),
    yearly: t("Vuositilaus", "Annual subscription", "Årsavgift"),
    contact: t("Kysy käyttöönotosta", "Ask about setup", "Fråga om anslutning"),
    trial: t(
      "Kokeile simulaattorilla",
      "Try Bank Simulator",
      "Prova banksimulatorn",
    ),
    price: t(
      "Pankkiyhteys yrityksellesi",
      "Bank connection for your business",
      "Bankförbindelse för ditt företag",
    ),
    separate: t(
      "Maksuaineistojen luontiin tarvitaan erillinen Processing API -tilaus.",
      "Creating payment files requires a separate Processing API subscription.",
      "För att skapa betalningsfiler behövs ett separat abonnemang på Processing API.",
    ),
    terms: t(
      "Tarvitset oman Odoo 19 Community -asennuksen ja palvelukohtaiset käyttöoikeudet. Pankkisimulaattori tilataan erikseen (150 € / 3 kk + ALV).",
      "You need self-hosted Odoo 19 Community and access to each provider. Bank Simulator is separate (€150 for three months plus VAT).",
      "Du behöver en egen installation av Odoo 19 Community och behörighet för varje tjänst. Banksimulatorn beställs separat (150 € för tre månader plus moms).",
    ),
    usage: t(
      "Asennus ja testaus",
      "Installation and testing",
      "Installation och testning",
    ),
    access: t(
      "Varmista Maventan laskujen lähetysoikeus erikseen.",
      "Confirm Maventa sending access separately.",
      "Kontrollera sändningsrätten för Maventa separat.",
    ),
    count: t("Pankkitilejä", "Bank accounts", "Bankkonton"),
    less: t("Vähennä tilejä", "Remove account", "Minska antalet konton"),
    more: t("Lisää tili", "Add account", "Lägg till ett konto"),
    store: t("Avaa Odoo Apps", "Open Odoo Apps", "Öppna Odoo Apps"),
    allApps: t("Kaikki Odoo-sovellukset", "All Odoo apps", "Alla Odoo-appar"),
  };
}
