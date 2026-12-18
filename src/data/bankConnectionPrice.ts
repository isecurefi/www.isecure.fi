import type { Lang } from "../types";

type Offer = {
  title: string;
  description: string;
  rate: string;
  terms: string;
  label: string;
  note: string;
  action: string;
};

type Copy = {
  heading: string;
  accounts: Offer;
  licences: Offer;
  error: string;
  billed: string;
  monthly: string;
  annual: string;
  fees: string;
  compare: string;
  own: string;
  upkeep: string;
  api: string;
  included: string;
};

export const pricingCopy: Record<Lang, Copy> = {
  fi: {
    heading: "Mitä pankkiyhteys maksaa?",
    accounts: {
      title: "Yrityksen omat tilit",
      description:
        "Liität oman yrityksesi pankkitilit taloushallinto-ohjelmaasi.",
      rate: "7,90 € / pankkitili / kk",
      terms:
        "Käytätkö Odoota? ISECuren viisi Odoo-sovellusta ovat maksuttomia. Tuotantoyhteys vaatii maksullisen tilauksen.",
      label: "Omat pankkitilit",
      note: "Kertaluonteinen käyttöönottomaksu on 100 € yritystä kohden.",
      action: "Tutustu Odoo-sovelluksiin →",
    },
    licences: {
      title: "Integraattori",
      description:
        "Tarjoat pankkiyhteyksiä asiakkaillesi osana omaa ohjelmistoasi.",
      rate: "Alkaen 38 € / kk",
      terms:
        "Perusmaksu 18 €/kk ja 2 €/kk tililisenssiltä. Lisenssit myydään 10 kappaleen paketeissa.",
      label: "Tarvittavat tililisenssit",
      note: "Kertaluonteinen käyttöönottomaksu on 200 € integraattoria kohden.",
      action: "Katso integraattorin hinnasto →",
    },
    error: "Anna tilimäärä kokonaislukuna yhdestä alkaen.",
    billed: "Laskutettavat lisenssit",
    monthly: "Kuukaudessa",
    annual: "Vuodessa",
    fees: "Laskutamme vuosittain. Hintoihin lisätään ALV. Pankkien ja muiden palveluntarjoajien mahdolliset maksut tulevat erikseen.",
    compare: "Oma toteutus vai valmis rajapinta?",
    own: "Oma toteutus.",
    upkeep:
      "Laske mukaan myös ylläpito. Tiimisi rakentaa tapahtumalokin ja hälytykset, uusii varmenteet sekä päivittää ja testaa yhteydet aina, kun pankkien rajapinnat muuttuvat.",
    api: "ISECuren rajapinta.",
    included:
      "Me ylläpidämme pankkiyhteyksiä ja hoidamme pankkikohtaiset muutokset. Voit aloittaa tiliotteista ja hakea myöhemmin saman rajapinnan kautta myös Vipps MobilePay -raportit ja Maventan laskutiedot. Molemmat sisältyvät ISECuren palvelun hintaan.",
  },
  en: {
    heading: "How much does a bank connection cost?",
    accounts: {
      title: "Your own bank accounts",
      description:
        "Connect your company’s bank accounts to your accounting software.",
      rate: "€7.90 per account per month",
      terms:
        "Using Odoo? All five ISECure apps are free. You need a paid subscription to connect to your bank.",
      label: "Bank accounts",
      note: "One-time setup fee of €100 per company.",
      action: "Explore the Odoo apps →",
    },
    licences: {
      title: "Integrators",
      description:
        "Offer bank connections to your customers as part of your software.",
      rate: "From €38 a month",
      terms:
        "The monthly fee is €18 plus €2 per account licence. Licences come in packs of 10.",
      label: "Licences needed",
      note: "One-time setup fee of €200 per integrator.",
      action: "See integrator pricing →",
    },
    error: "Enter a whole number greater than zero.",
    billed: "Licences billed",
    monthly: "Monthly cost",
    annual: "Annual cost",
    fees: "We bill annually. Prices exclude VAT and any fees charged by banks or other service providers.",
    compare: "Build your own bank connections or use an API?",
    own: "Your own integration.",
    upkeep:
      "Budget for ongoing maintenance. Your team needs to keep an audit log, set up alerts and renew certificates. Whenever a bank changes its interface, you also need to update and test the connection.",
    api: "The ISECure API.",
    included:
      "We maintain the connections and handle changes at each bank. You can start with bank statements and later use the same API to get Vipps MobilePay reports and invoice data from Maventa. Both are included in your ISECure subscription.",
  },
  se: {
    heading: "Vad kostar en bankförbindelse?",
    accounts: {
      title: "Företagets egna konton",
      description:
        "Du ansluter företagets bankkonton till ditt ekonomiprogram.",
      rate: "7,90 € per konto och månad",
      terms:
        "Använder du Odoo? Alla fem appar från ISECure är gratis. För att ansluta till banken behöver du ett betalt abonnemang.",
      label: "Antal bankkonton",
      note: "Varje företag betalar en engångsavgift på 100 € vid start.",
      action: "Se apparna för Odoo →",
    },
    licences: {
      title: "Integratörer",
      description:
        "Du erbjuder dina kunder bankförbindelser som en del av ditt program.",
      rate: "Från 38 € i månaden",
      terms:
        "Grundavgiften är 18 € i månaden. Varje kontolicens kostar 2 € i månaden. Licenserna säljs i paket om 10.",
      label: "Licenser du behöver",
      note: "Varje integratör betalar en engångsavgift på 200 € vid start.",
      action: "Se priserna för integratörer →",
    },
    error: "Ange ett heltal som är större än noll.",
    billed: "Licenser som faktureras",
    monthly: "Per månad",
    annual: "Per år",
    fees: "Vi fakturerar årsvis. Moms tillkommer. Banker och andra tjänsteleverantörer kan ta ut egna avgifter.",
    compare: "Bygga egna bankförbindelser eller använda ett färdigt API?",
    own: "Egen lösning.",
    upkeep:
      "Räkna med tid för underhåll. Du behöver logga överföringar, ställa in larm och förnya certifikat. När en bank ändrar sitt gränssnitt måste du anpassa och testa anslutningen.",
    api: "ISECures API.",
    included:
      "Vi sköter bankförbindelserna och håller dem uppdaterade. Du kan börja med kontoutdrag och senare hämta rapporter från Vipps MobilePay och fakturauppgifter från Maventa via samma API. Båda ingår i ditt abonnemang hos ISECure.",
  },
};
