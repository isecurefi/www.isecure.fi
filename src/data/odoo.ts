import type { Lang } from "../types";

// Cover artwork comes from each module's static/description/example.png.
export const apps = [
  { key: "bank_statement", name: "Bank Statements" },
  { key: "bank_payment", name: "Payment Uploads" },
  { key: "maventa", name: "Maventa" },
  { key: "mobilepay", name: "Vipps MobilePay" },
  { key: "reconciliation", name: "Reconciliation" },
] as const;

type Page = {
  title: string;
  meta: string;
  country: string;
  lead: string;
  terms: string;
  region: string;
  store: string;
  setup: string;
  guide: string;
  contact: string;
  steps: { title: string; text: string }[];
  cards: Record<
    (typeof apps)[number]["key"],
    { example: string; description: string }
  >;
};
export const odoo: Record<Lang, Page> = {
  en: {
    title: "Odoo for Finland – bank statements and SEPA payments",
    country: "Finland",
    meta: "Connect Odoo 19 Community to Finnish banks. Import statements, send SEPA payments and reconcile transactions. Explore five free apps and check connection fees.",
    lead: "Bring Finnish bank statements, payments, e-invoices and MobilePay payouts into Odoo. Start with Bank Statements and add the apps you need.",
    terms:
      "All five apps are free. Live connections require a paid ISECure subscription.",
    region: "Odoo apps and setup",
    store: "View on Odoo Apps",
    setup: "Getting started",
    guide: "Setup guide",
    contact: "Contact ISECure",
    steps: [
      {
        title: "Install Bank Statements",
        text: "Use a self-hosted Odoo 19 Community installation with the ISECure Python SDK 2.3.0. Your Odoo administrator can install the required add-ons.",
      },
      {
        title: "Try a sample statement",
        text: "In Odoo, go to Invoicing → ISECure → ISECure Setup. Choose Bank Simulator and use a separate test company to practise without moving money.",
      },
      {
        title: "Connect your services",
        text: "We tested payments with Bank Simulator and invoice delivery with Maventa Stage. Confirm live access with your bank or provider before sending.",
      },
    ],
    cards: {
      bank_statement: {
        example:
          "A €125.50 payout and €200 in payments bring the balance from €1,000 to €925.50.",
        description:
          "Download euro statements from your Finnish bank. Check each transaction and the opening and closing balances, then choose which statements to import into Odoo.",
      },
      bank_payment: {
        example:
          "Two supplier bills of €125.50 and €74.50 make one €200 payment file.",
        description:
          "Group supplier payments into one SEPA file. Review the recipients and amounts, sign in Odoo and send the file to your bank. Check the bank’s reply before posting the payments.",
      },
      maventa: {
        example:
          "A €100 purchase plus €25.50 VAT becomes a €125.50 draft bill.",
        description:
          "Bring supplier e-invoices and credit notes into Odoo as drafts. Check the VAT against the original invoice. You can also review and approve customer invoices and credit notes for delivery through Maventa.",
      },
      mobilepay: {
        example:
          "€150 in sales minus €20 in refunds and €4.50 in fees leaves a €125.50 payout.",
        description:
          "See how much Vipps MobilePay paid into your bank account each day. Odoo brings sales, refunds and fees together in one draft entry so you can check the payout before posting it.",
      },
      reconciliation: {
        example:
          "The €125.50 payout matches a €125.50 bank deposit with a difference of €0.",
        description:
          "Match bank transactions to entries you’ve already posted in Odoo. The app checks the reference, amount and date. If a customer pays several invoices at once, you can review how to split the payment.",
      },
    },
  },
  fi: {
    title: "Odoo-pankkiyhteys – tiliotteet ja SEPA-maksut",
    country: "Suomi",
    meta: "Tuo tiliotteet suomalaisista pankeista Odoo 19 Communityyn ja lähetä SEPA-maksut pankkiin. Tutustu viiteen maksuttomaan sovellukseen ja pankkiyhteyden hintaan.",
    lead: "Tuo suomalaisten pankkien tiliotteet, maksut, verkkolaskut ja MobilePay-tilitykset Odooseen. Aloita Bank Statements -sovelluksesta ja lisää muut tarpeen mukaan.",
    terms:
      "Kaikki viisi sovellusta ovat maksuttomia. Tuotantokäyttö edellyttää maksullista ISECure-tilausta.",
    region: "Odoo-sovellukset ja käyttöönotto",
    store: "Katso Odoo Apps -kaupassa",
    setup: "Näin pääset alkuun",
    guide: "Käyttöohje englanniksi",
    contact: "Ota yhteyttä",
    steps: [
      {
        title: "Asenna Bank Statements",
        text: "Tarvitset oman Odoo 19 Community -asennuksen ja ISECuren Python SDK:n version 2.3.0. Odoon pääkäyttäjä voi asentaa tarvittavat lisäosat.",
      },
      {
        title: "Kokeile tiliotteen tuontia",
        text: "Avaa Odoossa Invoicing → ISECure → ISECure Setup. Valitse Bank Simulator ja harjoittele erillisessä testiyrityksessä. Rahaa ei siirry.",
      },
      {
        title: "Yhdistä palvelusi",
        text: "Testasimme maksut pankkisimulaattorilla ja laskujen lähetyksen Maventan testiympäristössä. Varmista käyttöoikeudet pankiltasi tai palveluntarjoajaltasi ennen lähetystä.",
      },
    ],
    cards: {
      bank_statement: {
        example:
          "Tilin alkusaldo on 1 000 €. Tilityksen 125,50 € ja maksujen 200 € jälkeen loppusaldo on 925,50 €.",
        description:
          "Hae euromääräiset tiliotteet suomalaisesta pankistasi. Tarkista tilitapahtumat sekä alku- ja loppusaldo. Valitse sitten, mitkä tiliotteet tuot Odoon pankkipäiväkirjaan.",
      },
      bank_payment: {
        example:
          "Kaksi ostolaskua, 125,50 € ja 74,50 €, muodostavat 200 euron maksuaineiston.",
        description:
          "Kokoa toimittajille maksettavat laskut yhteen SEPA-maksuaineistoon. Tarkista saajat ja summat, allekirjoita aineisto Odoossa ja lähetä se pankkiin. Tarkista pankin vastaus ennen maksujen kirjaamista.",
      },
      maventa: {
        example:
          "100 euron ostoon lisätään 25,50 € arvonlisäveroa. Laskun loppusumma on 125,50 €.",
        description:
          "Tuo ostolaskut ja hyvityslaskut Odooseen luonnoksina. Tarkista arvonlisävero alkuperäisestä laskusta. Voit myös tarkistaa ja hyväksyä asiakkaille lähtevät laskut ja hyvityslaskut lähetettäviksi Maventan kautta.",
      },
      mobilepay: {
        example:
          "Kun 150 euron myynnistä vähennetään 20 € palautuksia ja 4,50 € kuluja, tilille tulee 125,50 €.",
        description:
          "Näet, paljonko Vipps MobilePay tilitti pankkitilillesi päivittäin. Odoo kokoaa myynnit, palautukset ja kulut samalle tositteelle. Tarkista tilitys ennen kuin kirjaat sen.",
      },
      reconciliation: {
        example:
          "Sekä tilitys että pankkitilille saapunut maksu ovat 125,50 €. Erotus on 0 €.",
        description:
          "Täsmäytä pankkitapahtumat Odoon kirjauksiin viitteen, summan ja päivämäärän perusteella. Jos asiakas maksaa monta laskua kerralla, voit tarkistaa, miten maksu jaetaan laskuille.",
      },
    },
  },
  se: {
    title: "Odoo i Finland – kontoutdrag och SEPA-betalningar",
    country: "Finland",
    meta: "Anslut Odoo 19 Community till finländska banker. Hämta kontoutdrag och skicka SEPA-betalningar. Se fem kostnadsfria appar och vad anslutningen kostar.",
    lead: "Hantera finländska kontoutdrag, betalningar, e-fakturor och utbetalningar från MobilePay i Odoo. Börja med Bank Statements och lägg till de appar du behöver.",
    terms:
      "Alla fem appar är kostnadsfria. För att använda tjänsterna i drift behöver du ett betalt ISECure-abonnemang.",
    region: "Odoo-appar och installation",
    store: "Visa i Odoo Apps",
    setup: "Kom igång",
    guide: "Guide på engelska",
    contact: "Kontakta ISECure",
    steps: [
      {
        title: "Installera Bank Statements",
        text: "Du behöver en egen installation av Odoo 19 Community och version 2.3.0 av ISECures Python SDK. Din Odoo-administratör kan installera tilläggen.",
      },
      {
        title: "Prova att importera ett kontoutdrag",
        text: "Öppna Invoicing → ISECure → ISECure Setup i Odoo. Välj Bank Simulator och öva i ett separat testföretag utan att flytta pengar.",
      },
      {
        title: "Anslut dina tjänster",
        text: "Vi testade betalningar med banksimulatorn och fakturaleveranser i Maventas testmiljö. Kontrollera dina behörigheter med banken eller tjänsteleverantören innan du skickar betalningar eller fakturor.",
      },
    ],
    cards: {
      bank_statement: {
        example:
          "Från ett ingående saldo på 1 000 € ger en insättning på 125,50 € och betalningar på 200 € ett utgående saldo på 925,50 €.",
        description:
          "Hämta kontoutdrag i euro från din finländska bank. Kontrollera transaktionerna samt ingående och utgående saldo. Välj sedan vilka kontoutdrag du vill importera till Odoos bankjournal.",
      },
      bank_payment: {
        example:
          "Två leverantörsfakturor på 125,50 € och 74,50 € blir en betalningsfil på 200 €.",
        description:
          "Samla betalningar till leverantörer i en SEPA-fil. Kontrollera mottagare och belopp, signera filen i Odoo och skicka den till banken. Läs bankens svar innan du bokför betalningarna.",
      },
      maventa: {
        example:
          "Ett inköp på 100 € plus 25,50 € i moms ger ett fakturabelopp på 125,50 €.",
        description:
          "Importera leverantörsfakturor och kreditfakturor som utkast i Odoo. Kontrollera momsen mot originalet. Du kan också granska och godkänna kundfakturor och kreditfakturor för leverans via Maventa.",
      },
      mobilepay: {
        example:
          "Efter återbetalningar på 20 € och avgifter på 4,50 € ger en försäljning på 150 € en utbetalning på 125,50 €.",
        description:
          "Se hur mycket Vipps MobilePay har betalat in på ditt bankkonto varje dag. Odoo sammanställer försäljning, återbetalningar och avgifter i ett utkast som du kan granska innan du bokför det.",
      },
      reconciliation: {
        example:
          "Utbetalningen och insättningen på kontot är båda 125,50 €. Differensen är 0 €.",
        description:
          "Stäm av banktransaktioner mot bokförda poster i Odoo. Appen kontrollerar referens, belopp och datum. Om en kund betalar flera fakturor på en gång kan du granska hur betalningen fördelas.",
      },
    },
  },
};
