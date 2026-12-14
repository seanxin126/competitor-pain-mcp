/**
 * Seller billing settings. These values are public.
 *
 * checkoutUrl is the landing page buyers open to pay. It is not a secret.
 * licensePublicKey is the Ed25519 public key only (JWK x, 32 raw bytes).
 * Never put the license private key, or a Paddle API key, in this file.
 */
export const billingConfig = {
  priceLabel: "$10/mo",
  productId: "signalradar-pro",
  checkoutUrl: "https://seanxin126.github.io/signalradar/#pro",
  licensePublicKey: "Y5nK9aRTawMDqfgxrfZ1N7HfrGHa_oPIpe2Brr48hL4",
};
