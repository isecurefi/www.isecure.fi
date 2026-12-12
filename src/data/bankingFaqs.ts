import { bankingPricingFaq } from "./bankingPricing";

export const bankingFaqs = {
  fi: [
    {
      q: "Mitä testaukseen ja tuotantoon siirtymiseen tarvitaan?",
      a: "Testauksen voi aloittaa testiympäristöllä, OpenAPI-kuvauksella ja simulator-pankilla. Tuore simulator-rekisteröinti luo ensimmäisen camt.053.001.02-tiliotteen listattavaksi ja ladattavaksi. Tuotantoon tarvitaan pankin yritysasiakassopimus, pankin tunnukset ja varmenteet; ISECure hoitaa teknisen rajapinnan, varmenneprosessin ja käyttöönoton.",
    },
    {
      q: "Mitä aineistotyyppejä tuetaan?",
      a: "ISECure ei suodata tai prosessoi pankkiaineistoja aineistotyypin perusteella. Käytännössä sama malli tukee pankin sallimia aineistoja, kuten pain.001-maksuja, camt.053-tiliotteita ja muita pankkikohtaisia WS-kanavan tiedostotyyppejä.",
    },
    {
      q: "Voiko SDK:ta käyttää ilman vendor lock-inia?",
      a: "Kyllä. API tukee pankkivarmenteiden tuontia ja vientiä. Pankin salainen avain viedään vain salattuna asiakkaan rekisteröidylle PGP-vientiavaimelle.",
    },
    {
      q: "Kuinka varmenteiden uusinta hoidetaan?",
      a: "ISECure hoitaa PKI-varmenteiden elinkaaren, uusinnat ja KMS-salatun säilytyksen AWS:n PCI DSS -sertifioiduilla komponenteilla, jolloin tuotetiimin ei tarvitse rakentaa omaa varmennevarastoa.",
    },
    {
      q: "Miten hinnoittelu määräytyy?",
      a: bankingPricingFaq.fi,
    },
    {
      q: "Missä data ja avaimet sijaitsevat?",
      a: "Palvelu toimii AWS-ympäristössä PCI DSS -sertifioiduilla komponenteilla. Avaimet säilytetään KMS-salattuina, ja pankkiyhteys on erillinen hosted-palvelu asiakkaan ohjelmistotiimistä.",
    },
  ],
  en: [
    {
      q: "What do we need for testing and production?",
      a: "You can start with the test environment, OpenAPI description, and bank simulator. A fresh simulator enrollment creates the first camt.053.001.02 statement for listing and download. Production still requires the bank's corporate agreement, bank credentials, and certificates; ISECure handles the technical API, certificate process, and onboarding.",
    },
    {
      q: "Which file types are supported?",
      a: "ISECure does not filter or process bank files by file type. In practice, the same model supports the material allowed by the bank, including pain.001 payments, camt.053 statements, and other bank-specific WS-channel file types.",
    },
    {
      q: "Can we use the SDK without vendor lock-in?",
      a: "Yes. The API supports bank certificate import/export. A bank private key is exported only encrypted to the customer's registered PGP export key.",
    },
    {
      q: "How is certificate renewal handled?",
      a: "ISECure handles the PKI certificate lifecycle, renewals, and KMS-encrypted storage using AWS PCI DSS certified components, so the product team does not have to build its own certificate vault.",
    },
    {
      q: "How does pricing work?",
      a: bankingPricingFaq.en,
    },
    {
      q: "Where are data and keys hosted?",
      a: "The service runs on AWS with PCI DSS certified components. Keys are stored with KMS encryption, and the bank connection runs as a separate hosted service from the customer software team.",
    },
  ],
  se: [
    {
      q: "Vad behövs för testning och produktion?",
      a: "Ni kan börja med testmiljön, OpenAPI-beskrivningen och banken simulator. En ny simulatorregistrering skapar det första camt.053.001.02-kontoutdraget för listning och hämtning. Produktion kräver fortfarande bankens företagsavtal, bankkonton och certifikat; ISECure hanterar det tekniska API:t, certifikatprocessen och onboardingen.",
    },
    {
      q: "Vilka filtyper stöds?",
      a: "ISECure filtrerar eller bearbetar inte bankfiler enligt filtyp. I praktiken stöder samma modell det material banken tillåter, inklusive pain.001-betalningar, camt.053-kontoutdrag och andra bankspecifika WS-kanalens filtyper.",
    },
    {
      q: "Kan SDK:t användas utan leverantörslåsning?",
      a: "Ja. API:t stöder import/export av bankcertifikat. En privat banknyckel exporteras endast krypterad till kundens registrerade PGP-exportnyckel.",
    },
    {
      q: "Hur hanteras förnyelse av certifikat?",
      a: "ISECure hanterar PKI-certifikatens livscykel, förnyelser och KMS-krypterad lagring med AWS-komponenter certifierade för PCI DSS, så produktteamet behöver inte bygga ett eget certifikatvalv.",
    },
    {
      q: "Hur fungerar prissättningen?",
      a: bankingPricingFaq.se,
    },
    {
      q: "Var finns data och nycklar?",
      a: "Tjänsten körs på AWS med PCI DSS-certifierade komponenter. Nycklar lagras med KMS-kryptering och bankförbindelsen körs som en separat hosted-tjänst från kundens mjukvaruteam.",
    },
  ],
};
