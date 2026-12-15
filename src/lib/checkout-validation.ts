import type { ShippingAddress } from "@/lib/types";

// Shared by the checkout form (to show a friendly error before anything is
// sent) AND createCheckoutSession in checkout/actions.ts (the real guard —
// a Server Action can be called directly, so the browser's checks alone
// can't be trusted). Keeping both on the same function means they can
// never drift apart.

// Same loose phone check as the form's `pattern` attribute: digits with
// optional +, spaces, dashes, and parens, 7–20 characters long.
const PHONE_REGEX = /^[+]?[0-9()\-\s]{7,20}$/;

// US ZIP code: 5 digits, optionally followed by -4 more ("33101" or
// "33101-1234").
export const ZIP_REGEX = /^\d{5}(-\d{4})?$/;

// Basic email shape check (something@something.something) — enough to
// catch typos like a missing "@", not full RFC validation.
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface CheckoutContactInput {
  customerName: string;
  customerEmail: string;
  shippingAddress: ShippingAddress;
}

// Returns a customer-facing error message for the first problem found, or
// null if everything needed to actually ship the order is there.
// Everything is trimmed first, so a field that's only spaces counts as
// empty (the browser's `required` attribute alone lets "   " through).
export function validateCheckoutDetails({
  customerName,
  customerEmail,
  shippingAddress,
}: CheckoutContactInput): string | null {
  const name = customerName?.trim() ?? "";
  const email = customerEmail?.trim() ?? "";
  const line1 = shippingAddress?.line1?.trim() ?? "";
  const city = shippingAddress?.city?.trim() ?? "";
  const state = shippingAddress?.state?.trim() ?? "";
  const postalCode = shippingAddress?.postalCode?.trim() ?? "";
  const phone = shippingAddress?.phone?.trim() ?? "";

  if (!name) return "Please enter your full name.";
  if (!EMAIL_REGEX.test(email)) return "Please enter a valid email address.";
  if (!PHONE_REGEX.test(phone)) return "Please enter a valid phone number.";

  if (!line1) return "Please enter your street address.";
  // A real US street address always has a house/building number in it
  // ("123 Main St", "PO Box 45") — this catches orders where only a city
  // or street name got typed into the Address field.
  if (!/\d/.test(line1)) {
    return "Please enter your full street address, including the house or building number.";
  }

  if (!city) return "Please enter your city.";
  if (!state) return "Please enter your state.";
  if (!ZIP_REGEX.test(postalCode)) {
    return "Please enter a valid 5-digit ZIP code.";
  }

  return null;
}
