"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { toast } from "sonner";

import { useCart } from "@/lib/cart-context";
import { calculateShipping } from "@/lib/shipping";
import { validateCheckoutDetails } from "@/lib/checkout-validation";
import { createCheckoutSession } from "@/app/(storefront)/checkout/actions";
import {
  AddressAutocomplete,
  type ParsedAddress,
} from "@/components/checkout/address-autocomplete";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

interface CheckoutFormProps {
  initialName: string;
  initialEmail: string;
}

// Blank shipping-address shape, spread into state so each field has its
// own controlled input below.
const BLANK_ADDRESS = {
  line1: "",
  line2: "",
  city: "",
  state: "",
  postalCode: "",
  // Fixed, not user-editable (see the Country field below) — shipping is
  // US-only for now, see createPendingOrder in checkout/actions.ts for the
  // server-side enforcement of this.
  country: "United States",
  phone: "",
};

// Scoped to just this form's inputs (instead of editing the shared
// Input component, which every other page also uses) so the fields stand
// out against the page background: white background, black typed text,
// white placeholder text. The `!` forces the white to win no matter what
// else ends up in the merged class list.
const FIELD_CLASS = "!bg-white text-black placeholder:text-white shadow-sm";

// Loose but real phone validation — digits with optional +, spaces,
// dashes, and parens, long enough to be an actual phone number. Not full
// E.164 parsing, just enough to stop obviously-fake input like "asdf".
const PHONE_PATTERN = "^[+]?[0-9()\\-\\s]{7,20}$";

// Street address must contain a house/building number somewhere ("123
// Main St", "PO Box 45") — same rule as checkout-validation.ts, here so
// the browser's own bubble catches it before submit.
const STREET_PATTERN = ".*\\d.*";

export function CheckoutForm({ initialName, initialEmail }: CheckoutFormProps) {
  const { items, subtotal } = useCart();

  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [address, setAddress] = useState(BLANK_ADDRESS);
  // Opt-in only, unchecked by default — SMS marketing needs the
  // customer's clear affirmative consent, unlike marketing email (see the
  // Privacy Policy's "Marketing communications" section).
  const [smsConsent, setSmsConsent] = useState(false);
  // Required — unlike SMS consent, checkout can't proceed without this
  // one, both here (before we even call the server) and again in
  // createCheckoutSession (never trust that the client actually enforced it).
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Ref callback for the invisible native checkbox mirroring termsAccepted
  // (see the Terms checkbox below) — gives an unchecked Terms box the
  // browser's own validation bubble, same as every other field, but with
  // our own message instead of the browser's default wording. An input
  // with a non-empty custom validity message counts as invalid, so this
  // alone blocks submit until the box is checked.
  //
  // A ref callback (re-run on every render) instead of a useEffect on
  // purpose: the form only renders once the cart has loaded from
  // localStorage, a moment AFTER this component first mounts — an effect
  // keyed on termsAccepted ran while the checkbox didn't exist yet and
  // never ran again, so the box was never marked invalid at all.
  function syncTermsValidity(input: HTMLInputElement | null) {
    input?.setCustomValidity(
      termsAccepted ? "" : "Please accept the Terms and Conditions to continue."
    );
  }

  function updateAddress(field: keyof typeof BLANK_ADDRESS, value: string) {
    setAddress((prev) => ({ ...prev, [field]: value }));
  }

  // Fills in the rest of the address fields from a chosen suggestion, but
  // leaves them as normal editable inputs — Google's parse isn't always
  // exact, so the customer can still correct anything.
  function handleAddressSelect(parsed: ParsedAddress) {
    setAddress((prev) => ({
      ...prev,
      line1: parsed.line1 || prev.line1,
      city: parsed.city || prev.city,
      state: parsed.state || prev.state,
      postalCode: parsed.postalCode || prev.postalCode,
      // Country isn't updated from the picked suggestion — it's fixed to
      // "United States", see BLANK_ADDRESS above.
    }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    // The browser's `required` attributes can't cover the Address field
    // when Google's autocomplete widget is active (it isn't a real form
    // input), so every field is checked here too — same rules the server
    // re-checks in createCheckoutSession.
    const detailsError = validateCheckoutDetails({
      customerName: name,
      customerEmail: email,
      shippingAddress: address,
    });
    if (detailsError) {
      toast.error(detailsError);
      return;
    }

    if (!termsAccepted) {
      toast.error("Please accept the Terms and Conditions to continue.");
      return;
    }

    setSubmitting(true);

    try {
      // Creates the pending order in Supabase, then starts a Stripe
      // Checkout Session and hands back its URL. We don't clear the cart
      // or show a confirmation here — the customer still has to actually
      // pay on Stripe's page first. That happens on /checkout/success,
      // which only renders once Stripe confirms the payment.
      const { url } = await createCheckoutSession({
        customerName: name,
        customerEmail: email,
        shippingAddress: address,
        items: items.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
        })),
        smsMarketingConsent: smsConsent,
        termsAccepted,
      });

      window.location.href = url;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't start checkout."
      );
      setSubmitting(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center py-20 text-center">
        <ShoppingBag className="size-12 text-muted-foreground" />
        <h2 className="mt-4 text-xl font-semibold text-foreground">
          Your cart is empty
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Add something to your cart before checking out.
        </p>
        <Button
          className="mt-6"
          nativeButton={false}
          render={<Link href="/shop" />}
        >
          Continue Shopping
        </Button>
      </div>
    );
  }

  const shipping = calculateShipping();
  const total = subtotal + shipping;

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-3"
    >
      {/* Shipping details — stacks full-width on mobile, takes the left
          two columns from `lg` up. */}
      <div className="flex flex-col gap-4 lg:col-span-2">
        <h2 className="text-lg font-semibold text-foreground">
          Contact &amp; shipping
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name">Full name</Label>
            <Input
              id="name"
              className={FIELD_CLASS}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              className={FIELD_CLASS}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="phone">Phone</Label>
          <Input
            id="phone"
            type="tel"
            className={FIELD_CLASS}
            required
            pattern={PHONE_PATTERN}
            title="Enter a valid phone number (digits only, 7–20 characters)"
            value={address.phone}
            onChange={(e) => updateAddress("phone", e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="line1">Street address</Label>
          <AddressAutocomplete
            id="line1"
            className={FIELD_CLASS}
            required
            pattern={STREET_PATTERN}
            title="Enter your full street address, including the house or building number"
            value={address.line1}
            onChange={(value) => updateAddress("line1", value)}
            onSelect={handleAddressSelect}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="line2">Apartment, suite, etc. (optional)</Label>
          <Input
            id="line2"
            className={FIELD_CLASS}
            value={address.line2}
            onChange={(e) => updateAddress("line2", e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="city">City</Label>
            <Input
              id="city"
              className={FIELD_CLASS}
              required
              value={address.city}
              onChange={(e) => updateAddress("city", e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="state">State / Province</Label>
            <Input
              id="state"
              className={FIELD_CLASS}
              required
              value={address.state}
              onChange={(e) => updateAddress("state", e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="postalCode">ZIP code</Label>
            <Input
              id="postalCode"
              className={FIELD_CLASS}
              required
              inputMode="numeric"
              pattern="\d{5}(-\d{4})?"
              title="Enter a 5-digit ZIP code"
              value={address.postalCode}
              onChange={(e) => updateAddress("postalCode", e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="country">Country</Label>
          {/* Disabled, not a free text field — we only ship within the
              United States for now, so there's nothing to type here. Kept
              visible (instead of removed) so the customer isn't confused by
              a missing field, and so it still reads clearly on the order
              summary/admin side. */}
          <Input id="country" className={FIELD_CLASS} disabled value={address.country} />
          <p className="text-xs text-muted-foreground">Shipping is only available within the U.S.</p>
        </div>
      </div>

      {/* Order summary — sticky sidebar from `lg` up, same treatment as
          the cart page's summary. */}
      <div className="lg:sticky lg:top-20 lg:h-fit">
        <div className="rounded-2xl border border-border bg-card p-6">
          <h2 className="text-lg font-semibold text-foreground">
            Order Summary
          </h2>

          <div className="mt-4 flex flex-col gap-2">
            {items.map((item) => (
              <div
                key={item.product.id}
                className="flex justify-between text-sm"
              >
                <span className="text-muted-foreground">
                  {item.quantity} &times; {item.product.name}
                </span>
                <span className="text-foreground">
                  ${(item.product.price * item.quantity).toFixed(2)}
                </span>
              </div>
            ))}
          </div>

          <Separator className="my-4" />

          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal</span>
              <span>${subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Shipping</span>
              <span>{shipping === 0 ? "Free" : `$${shipping.toFixed(2)}`}</span>
            </div>
          </div>

          <Separator className="my-4" />

          <div className="flex justify-between text-base font-semibold text-foreground">
            <span>Total</span>
            <span>${total.toFixed(2)}</span>
          </div>

          <div className="mt-4 flex items-start gap-2.5">
            <span className="relative mt-0.5 shrink-0">
              <Checkbox
                id="termsAccepted"
                checked={termsAccepted}
                onCheckedChange={setTermsAccepted}
              />
              {/* The styled Checkbox above isn't a native form field, so
                  the browser can't validate it. This invisible native one
                  sits right on top of it, stays in sync with it, and is
                  what the browser actually checks (and anchors its "Please
                  accept the Terms..." bubble to) on submit — see
                  syncTermsValidity above. */}
              <input
                ref={syncTermsValidity}
                type="checkbox"
                aria-hidden="true"
                tabIndex={-1}
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="pointer-events-none absolute inset-0 size-full opacity-0"
              />
            </span>
            {/* `block` overrides Label's own `flex` base style — with
                multiple children (this plain text plus the embedded
                links), flex would lay each one out as its own column
                instead of letting them wrap together as one paragraph. */}
            <Label htmlFor="termsAccepted" className="block text-sm font-normal text-foreground">
              I agree to the{" "}
              <Link href="/terms" className="text-primary underline">
                Terms and Conditions
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="text-primary underline">
                Privacy Policy
              </Link>
              .
            </Label>
          </div>

          {/* Opt-in checkbox for SMS marketing, right below the required
              Terms checkbox. Unchecked by default — see Privacy Policy for
              why this needs to be an explicit choice, not a default. */}
          <div className="mt-3 flex items-start gap-2.5">
            <Checkbox
              id="smsConsent"
              checked={smsConsent}
              onCheckedChange={setSmsConsent}
              className="mt-0.5"
            />
            <Label htmlFor="smsConsent" className="block text-sm font-normal text-foreground">
              Text me order updates and promotional offers from HotVitality.
              Msg &amp; data rates may apply, message frequency varies. Reply
              STOP to opt out at any time. See our{" "}
              <Link href="/privacy" className="text-primary underline">
                Privacy Policy
              </Link>
              .
            </Label>
          </div>

          {/* Creates a `pending` order in Supabase, then sends the
              customer to Stripe's hosted checkout page to actually pay.
              The order only flips to `paid` once Stripe's webhook
              confirms it. */}
          <Button
            type="submit"
            size="lg"
            disabled={submitting}
            className="mt-4 w-full"
          >
            {submitting ? "Redirecting to payment..." : "Continue to Payment"}
          </Button>
        </div>
      </div>
    </form>
  );
}
