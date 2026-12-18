import type { Lang } from "../types";

// Shared by the homepages, the bank connection guides and their FAQ metadata.
export const bankingPricingFaq: Record<Lang, string> = {
  fi: "Yrityksen omat pankkitilit maksavat 7,90 €/tili kuukaudessa. Lanseerauksen aikana emme peri yrityskohtaista 100 euron avausmaksua. Integraattorin hinta alkaa 38 eurosta kuukaudessa. Se sisältää 18 euron perusmaksun ja 10 tililisenssiä. Jokainen seuraava 10 lisenssin paketti maksaa 20 €/kk. Integraattori maksaa käyttöönotosta kerran 200 €. Laskutamme vuosittain. Hintoihin lisätään ALV.",
  en: "For your own business, you pay €7.90 per bank account per month. We waive the one-off €100 activation fee per company during launch. Integrators pay from €38 a month, including the €18 base fee and 10 account licences. Each additional pack of 10 licences costs €20 a month. Integrators pay a one-off setup fee of €200. We bill annually. Prices exclude VAT.",
  se: "För företagets egna bankkonton betalar du 7,90 € per konto och månad. Under lanseringen slopar vi startavgiften på 100 € per företag. För integratörer börjar priset på 38 € i månaden. Då ingår grundavgiften på 18 € och 10 kontolicenser. Varje extra paket med 10 licenser kostar 20 € i månaden. Integratörer betalar en engångsavgift på 200 € vid start. Vi fakturerar årsvis. Moms tillkommer.",
};
