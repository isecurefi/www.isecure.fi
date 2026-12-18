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
  first: string;
  annual: string;
  recurring: string;
  fees: string;
  question: string;
  answer: string;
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
        "Lanseerauksen aikana emme peri yrityskohtaista 100 euron avausmaksua. Laskutamme vuosittain.",
      label: "Omat pankkitilit",
      note: "Käytätkö Odoota? ISECuren viisi Odoo-sovellusta ovat maksuttomia. Tuotantoyhteys vaatii maksullisen tilauksen.",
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
      note: "Laskutamme vuosittain. Ensimmäisen vuoden hintaan sisältyy 200 euron käyttöönottomaksu.",
      action: "Katso integraattorin hinnasto →",
    },
    error: "Anna tilimäärä kokonaislukuna yhdestä alkaen.",
    billed: "Laskutettavat lisenssit",
    monthly: "Kuukaudessa",
    first: "Ensimmäinen vuosi",
    annual: "Vuodessa",
    recurring: "Jatkossa vuodessa",
    fees: "Hintoihin lisätään ALV. Pankkien ja muiden palveluntarjoajien mahdolliset maksut tulevat erikseen.",
    question: "Miten integraattorin tililisenssit lasketaan?",
    answer:
      "Laske yhteen loppuasiakkaidesi pankkitilit. Jokainen loppuasiakastili tarvitsee vähintään yhden lisenssin myös ilman pankkiyhteyttä. Jos tarvitset 11 lisenssiä, maksat kahdesta 10 lisenssin paketista. Perusmaksun kanssa hinta on 58 €/kk.",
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
        "We bill annually. During the launch, we waive the one-off €100 activation fee per company.",
      label: "Bank accounts",
      note: "Using Odoo? All five ISECure apps are free. You need a paid subscription to connect to your bank.",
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
      note: "We bill annually. The first year includes a one-off setup fee of €200.",
      action: "See integrator pricing →",
    },
    error: "Enter a whole number greater than zero.",
    billed: "Licences billed",
    monthly: "Monthly cost",
    first: "First year",
    annual: "Annual cost",
    recurring: "Annual cost from year 2",
    fees: "Prices exclude VAT and any fees charged by banks or other service providers.",
    question: "How many account licences do integrators need?",
    answer:
      "Count one licence per bank account across all your customers. Each customer account needs at least one licence, even if no bank account is connected. If you need 11 licences, you pay for two packs of 10. With the base fee, that comes to €58 a month.",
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
        "Vi fakturerar årsvis. Under lanseringen slopar vi startavgiften på 100 € per företag.",
      label: "Antal bankkonton",
      note: "Använder du Odoo? Alla fem appar från ISECure är gratis. För att ansluta till banken behöver du ett betalt abonnemang.",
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
      note: "Vi fakturerar årsvis. I priset för det första året ingår en startavgift på 200 €.",
      action: "Se priserna för integratörer →",
    },
    error: "Ange ett heltal som är större än noll.",
    billed: "Licenser som faktureras",
    monthly: "Per månad",
    first: "Första året",
    annual: "Per år",
    recurring: "Därefter per år",
    fees: "Moms tillkommer. Banker och andra tjänsteleverantörer kan ta ut egna avgifter.",
    question: "Hur många kontolicenser behöver en integratör?",
    answer:
      "Räkna ihop dina kunders bankkonton. Varje kundkonto kräver minst en licens, även om kontot saknar bankförbindelse. Behöver du 11 licenser betalar du för två paket med 10 licenser i varje. Med grundavgiften blir det 58 € i månaden.",
    compare: "Bygga egna bankförbindelser eller använda ett färdigt API?",
    own: "Egen lösning.",
    upkeep:
      "Räkna med tid för underhåll. Du behöver logga överföringar, ställa in larm och förnya certifikat. När en bank ändrar sitt gränssnitt måste du anpassa och testa anslutningen.",
    api: "ISECures API.",
    included:
      "Vi sköter bankförbindelserna och håller dem uppdaterade. Du kan börja med kontoutdrag och senare hämta rapporter från Vipps MobilePay och fakturauppgifter från Maventa via samma API. Båda ingår i ditt abonnemang hos ISECure.",
  },
};
