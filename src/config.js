/**
 * LaunchCheck runtime configuration.
 * Fill Gumroad fields after the product listing is live.
 * PROXY_URL is an optional CORS proxy prefix. If it contains "{url}",
 * that token is replaced with the encoded target URL; otherwise the
 * encoded target URL is appended.
 */
export const LAUNCHCHECK_CONFIG = {
  GUMROAD_PRODUCT_URL: "https://rebienal.gumroad.com/l/launchcheck",
  GUMROAD_PRODUCT_ID: "c2qeUG7FrhEOcvK4mC3Cew==",
  PROXY_URL: "",
  SUPPORT_EMAIL: "rebienaldev@gmail.com",
  PRICE_USD: "$19",
  PRICE_PHP: "₱999",
};

if (typeof window !== "undefined") {
  window.LAUNCHCHECK_CONFIG = LAUNCHCHECK_CONFIG;
}
