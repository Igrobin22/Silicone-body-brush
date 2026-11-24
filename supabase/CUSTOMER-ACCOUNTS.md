# PureForm customer sign-in

The static storefront uses the existing Supabase Auth project for email/password,
email confirmation, password reset, Google OAuth and local sign-out. Customer
auth uses `pureform.customer-auth.v1`, separate from admin. It does not grant
order/admin access or change the payment flow. Guest checkout remains available.

The pinned Supabase JS client loads only on the account page or when a browser
already has a customer session. It uses PKCE and manually exchanges callback
codes on account.html. Implicit token callbacks are not accepted. Passwords are
passed directly to Supabase, never logged or saved in site code.

## Supabase configuration

Keep email/password, email confirmations and public signup enabled. Configure
production SMTP capable of delivering verification and reset emails to customers.
Supabase's default email sender is restricted and is not production customer
email delivery.

Add these exact redirect URLs under Authentication → URL Configuration, retaining
existing admin recovery entries:

- https://silicone-body-brush.pages.dev/account.html
- https://silicone-body-brush.pages.dev/account.html?view=reset
- https://siliconebodybrush2.pages.dev/account.html
- https://siliconebodybrush2.pages.dev/account.html?view=reset
- http://127.0.0.1:8081/account.html
- http://127.0.0.1:8081/account.html?view=reset

Use `https://silicone-body-brush.pages.dev/account.html` as the Site URL.
The exact customer redirects and this default were saved on 2026-11-23; the
existing admin recovery URL remains allowed. Sessions and PKCE
verifiers are origin-specific; confirmation/reset links must open in the same
browser and domain where the request began.

## Google provider

Configure a PureForm web OAuth client in Google Auth Platform, with only basic
openid, email and profile scopes. Keep it External for customers. Google exempts
apps requesting only these basic identity scopes from the test-user allowlist;
other scopes have different requirements. See [Google's app-state guide](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview).

Authorized JavaScript origins:

- https://silicone-body-brush.pages.dev
- https://siliconebodybrush2.pages.dev
- http://127.0.0.1:8081

Authorized redirect URI:

- https://hibfipskhksboubibwbz.supabase.co/auth/v1/callback

Save the Google client ID and secret privately in Supabase's Google provider
settings and enable the provider. Never put the secret in frontend files or
chat. The customer button checks public provider availability before redirecting,
and gives an honest in-page message while it is not configured.

## Setup status (2026-11-24)

- Email/password and public signup are enabled, with email confirmation required.
- Customer redirect URLs are saved, including both storefront domains and local preview.
- Custom SMTP is enabled. After the owner copied the app password directly from
  Google and saved it, a live password-reset request succeeded and its email
  arrived in the business Gmail inbox. The verified email link opened the local
  new-password form. The owner saved a new password; the account page confirmed
  “Your password has been updated” and displayed the verified account profile.
  A separate fresh password sign-in after signing out has not been observed.
- Google Auth Platform branding is complete and the PureForm website web client
  has been created. The first unused secret was disabled and deleted with the
  owner's approval. The owner privately saved the replacement in Supabase, and
  a real Google sign-in completed successfully on the local account page.
  The other unused secret is disabled; only the configured replacement is active.
  The account page lists linked email and Google identities correctly.
- The business Google Cloud project is `pureform-515611`, owned by BuyX. Use its
  business contact `buyx.dxb@gmail.com` rather than the owner's personal account.
- The owner enabled 2-Step Verification on that business Google account.
- Gmail SMTP fields have been prepared in the dashboard (`smtp.gmail.com`, port
  587, sender/username `buyx.dxb@gmail.com`, sender name PureForm). The owner saved
  the configuration. The first generated app password was revoked with approval.
  The initial clipboard transfers were rejected by Gmail (SMTP 535); the owner's
  direct copy/save resolved this. Google now shows one app-password entry named
  `buyxyz`; the earlier PureForm app-password entries are no longer listed.
  This initial sender is subject to Gmail limits and is not a dedicated transactional
  email service. Move to a verified sending domain when one is available.
- Publish the customer account page, account assets and shared header changes
  together from `master`. Verify `/account` on both storefront domains after a
  release; Cloudflare Pages redirects the `.html` URL to this canonical path.
- Live row-level security is enabled for admin profiles, listings, content and
  orders. Admin access checks the server-managed admin_profiles role; customer
  signup metadata does not grant admin access.

## Verification

Test registration/confirmation, sign-in, incorrect credentials, logout, Google
selection/cancel/success, expired callbacks and password reset. Check the allowed
return destination, cross-tab sign-out and independent admin session. Never
create a real order just to test customer sign-in.
