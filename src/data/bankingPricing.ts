import type { Lang } from "../types";

// Shared by the visible FAQ and its search metadata.
export const bankingPricingFaq: Record<Lang, string> = {
  fi: "Perusmaksu 18 €/kk peritään kerran integraattorilta, ei jokaiselta loppuasiakkaalta. Lisäksi pankkitililisenssit maksavat 20 €/kk per 10 lisenssin paketti. Jokainen loppuasiakastili käyttää vähintään yhden lisenssin myös ilman pankkiyhteyttä. Tuotantokäyttöönotto maksaa kerran 200 € per integraattori. Vuosilaskutus, hintoihin lisätään ALV.",
  en: "The 18 €/month base fee is charged once per integrator, not per end customer. Bank account licenses cost an additional 20 €/month per pack of 10. Each end-customer account uses at least one license, even without a bank connection. Production setup costs 200 € once per integrator. Annual billing; VAT is added.",
  se: "Grundavgiften 18 €/mån tas ut en gång per integratör, inte per slutkund. Bankkontolicenser kostar dessutom 20 €/mån per paket med 10 licenser. Varje slutkundskonto använder minst en licens, även utan bankanslutning. Produktionsstart kostar 200 € en gång per integratör. Årsfakturering; moms tillkommer.",
};
