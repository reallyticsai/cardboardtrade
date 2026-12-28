/*
 * Local box prices and VAT rates from the owner's research report of 21 December 2026 (docs/CardboardTrade_report.html).
 * These are single shop listings: size, board, print and tax differ, so they are a starting point, never a verified buyer price.
 * `toPkr` is the State Bank of Pakistan rate of 18 December 2026. Canada is left out because it is outside our markets (D-008).
 * `check` is what we saw on 27 December 2026: "seen" = the shop page still showed this price; "single" = the page showed the
 * price for one box, not this quantity price; "blocked" = the page refused the check or did not show the price.
 */
export type MarketPrice = {
  country: string; currency: string; listed: number; pack: number; toPkr: number; basis: string; url: string;
  /** General VAT %. Null when there is no single national rate. It does not include customs duty. */
  vat: number | null; vatUrl: string; check: "seen" | "single" | "blocked";
};

export const RESEARCH_DATE = "21 December 2026";
/** `compiled_at` of the rates file that was compared with the couriers' published tables. */
export const CHECKED_RATES = "2026-12-21T07:03:00+00:00";

export const checkLabels = { seen: "Seen on 27 Dec", single: "Different price for one box", blocked: "Could not be checked" } as const;

export const localUnit = (m: MarketPrice) => m.listed / m.pack;
export const pkrEach = (m: MarketPrice) => localUnit(m) * m.toPkr;

export const MARKET_PRICES: readonly MarketPrice[] = [
  {"country": "DE", "currency": "EUR", "listed": 0.41, "pack": 1, "toPkr": 296.1381, "basis": "100 boxes, 150×100×100", "url": "https://www.verpackungs-discount24.de/faltkarton-150-x-100-x-100-mm-qual-120", "vat": 19, "vatUrl": "https://europa.eu/youreurope/business/finance-and-tax/vat/vat-rules-rates/", "check": "seen"},
  {"country": "FR", "currency": "EUR", "listed": 0.58, "pack": 1, "toPkr": 296.1381, "basis": "Each, auto bottom 150×100×100 ex tax", "url": "https://www.raja.fr/caisses-boites-tubes/caisses-carton-caisses-americaines/caisses-carton-simple-cannelure/caisse-carton-simple-cannelure-fond-automatique_skuCFA190.html", "vat": 20, "vatUrl": "https://europa.eu/youreurope/business/finance-and-tax/vat/vat-rules-rates/", "check": "blocked"},
  {"country": "BE", "currency": "EUR", "listed": 0.38, "pack": 1, "toPkr": 296.1381, "basis": "50 tier, 200×150×100", "url": "https://www.storopack-shop.be/fr/boites-en-carton/boites-carton-simple-cannelure/simple-cannelure-longueur-100mm/p/509366", "vat": 21, "vatUrl": "https://europa.eu/youreurope/business/finance-and-tax/vat/vat-rules-rates/", "check": "blocked"},
  {"country": "NL", "currency": "EUR", "listed": 0.3, "pack": 1, "toPkr": 296.1381, "basis": "100 boxes, 150×100×100 ex tax", "url": "https://www.verpakkingvoordeel.nl/verzenddozen/amerikaanse-vouwdozen/amerikaanse-vouwdoos-150x100/", "vat": 21, "vatUrl": "https://europa.eu/youreurope/business/finance-and-tax/vat/vat-rules-rates/", "check": "seen"},
  {"country": "SE", "currency": "SEK", "listed": 1.63, "pack": 1, "toPkr": 26.1972, "basis": "First tier, 135×135×150", "url": "https://www.nordahl.se/emballage/kartonger-lador/enlagers-wellador", "vat": 25, "vatUrl": "https://europa.eu/youreurope/business/finance-and-tax/vat/vat-rules-rates/", "check": "seen"},
  {"country": "IT", "currency": "EUR", "listed": 0.31, "pack": 1, "toPkr": 296.1381, "basis": "Base, 150×100×100 ex tax", "url": "https://bojopack.it/scatola-di-cartone-C55IT/scatola-kraft-C16IT/15x10x10-scatola-singola-in-cartone-ondulato-P20IT", "vat": 22, "vatUrl": "https://europa.eu/youreurope/business/finance-and-tax/vat/vat-rules-rates/", "check": "seen"},
  {"country": "ES", "currency": "EUR", "listed": 0.23, "pack": 1, "toPkr": 296.1381, "basis": "100 boxes, 150×100×100 ex tax", "url": "https://bojopack.es/caja-carton-ondulado-simple-15x10x10-P20ES", "vat": 21, "vatUrl": "https://europa.eu/youreurope/business/finance-and-tax/vat/vat-rules-rates/", "check": "single"},
  {"country": "DK", "currency": "DKK", "listed": 2.25, "pack": 1, "toPkr": 39.6114, "basis": "From, 150×100×100", "url": "https://hildebrandt-emballage-shop.dk/papkasser/enkeltlags/", "vat": 25, "vatUrl": "https://europa.eu/youreurope/business/finance-and-tax/vat/vat-rules-rates/", "check": "seen"},
  {"country": "FI", "currency": "EUR", "listed": 0.36, "pack": 1, "toPkr": 296.1381, "basis": "Each, 150×101×101", "url": "https://nx-trading.fi/tuote-avainsana/n-laatikko/", "vat": 25.5, "vatUrl": "https://europa.eu/youreurope/business/finance-and-tax/vat/vat-rules-rates/", "check": "seen"},
  {"country": "AE", "currency": "AED", "listed": 3.68, "pack": 1, "toPkr": 75.1946, "basis": "One option, white mailer 200×150×100 incl VAT", "url": "https://www.duboxx.ae/products/e-commerce-boxes-mailer-1-box-20x15x10cm-white", "vat": 5, "vatUrl": "https://u.ae/en/information-and-services/finance-and-investment/taxation/vat/valueaddedtaxvat", "check": "blocked"},
  {"country": "SA", "currency": "SAR", "listed": 37.52, "pack": 17, "toPkr": 73.6181, "basis": "17 pack, online promo, multiple sizes", "url": "https://www.temu.com/sa-en/17pcs-brown-multi-size-corrugated-cardboard-shipping-boxes-durable-and-sturdy-sizes-26cm-x-15cm-x-4cm-20cm-x-11cm-x-3-5cm-15cm-x-10cm-x-4cm-ideal-for-small-businesses-crafts-shipping-boxes-mailing-cartons--g-607248696843792.html", "vat": 15, "vatUrl": "https://www.zatca.gov.sa/en/RulesRegulations/VAT/Pages/About-Vat.aspx", "check": "blocked"},
  {"country": "KW", "currency": "KWD", "listed": 0.15, "pack": 1, "toPkr": 890.2996, "basis": "Each, 80 mm gift cube", "url": "https://albarakagroup.com/products/kraft-carton-box?variant=67938918334678", "vat": null, "vatUrl": "https://taxsummaries.pwc.com/kuwait/corporate/other-taxes", "check": "blocked"},
  {"country": "QA", "currency": "QAR", "listed": 15.0, "pack": 1, "toPkr": 75.7375, "basis": "Retail, 559×356×305", "url": "https://www.aceqatar.com/en/products/corrugated-shipping-box-55-9-x-35-6-x-30-5-cm/290855", "vat": null, "vatUrl": "https://taxsummaries.pwc.com/qatar/corporate/other-taxes", "check": "seen"},
  {"country": "BH", "currency": "BHD", "listed": 12.1, "pack": 100, "toPkr": 732.4906, "basis": "100 pack, meal box 310×240×70", "url": "https://hotpack.bh/collections/e-commerce-packaging", "vat": 10, "vatUrl": "https://www.bahrain.bh/new/en/business-vat_en.html", "check": "blocked"},
  {"country": "OM", "currency": "OMR", "listed": 17.5, "pack": 100, "toPkr": 717.3085, "basis": "100 pack, corrugated e-commerce, size not stated", "url": "https://hotpack.om/en/products/multipurpose-cardboard-corrugated-e-commerce-shipping-box-1", "vat": 5, "vatUrl": "https://taxsummaries.pwc.com/oman/corporate/other-taxes", "check": "blocked"},
  {"country": "US", "currency": "USD", "listed": 53.7, "pack": 100, "toPkr": 276.1709, "basis": "100 pack, 6×4×4 inches", "url": "https://shipping-depot.com/products/shipping-boxes-6x4x4", "vat": null, "vatUrl": "https://www.help.cbp.gov/s/article/Article-1919?language=en_US", "check": "blocked"},
  {"country": "GB", "currency": "GBP", "listed": 0.26, "pack": 1, "toPkr": 353.126, "basis": "100 boxes, 4×4×4 inches", "url": "https://www.bonustrading.co.uk/single-wall-carton", "vat": 20, "vatUrl": "https://www.gov.uk/vat-rates", "check": "seen"},
];
