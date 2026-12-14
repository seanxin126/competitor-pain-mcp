/**
 * Seller billing settings.
 *
 * Money cannot come in until the owner replaces every REPLACE_WITH_* value.
 * The steps are in the README under "What the owner must set up".
 *
 * checkoutUrl is the public page that opens Paddle Checkout. It is not a
 * secret. licensePublicKey is the Ed25519 public key only. Never put the
 * license private key, or a Paddle API key, in this file.
 */
export const billingConfig = {
  priceLabel: "$10/mo",
  productId: "signalradar-pro",
  checkoutUrl: "REPLACE_WITH_PADDLE_CHECKOUT_URL",
  licensePublicKey: "REPLACE_WITH_ED25519_PUBLIC_KEY",
};
