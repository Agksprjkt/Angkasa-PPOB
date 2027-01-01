import 'server-only';

import { randomInt, randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { formatAccountId } from './account-id';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { captcha, phoneNumber } from 'better-auth/plugins';
import { bearer } from 'better-auth/plugins/bearer';
import { accountIdCounter, accounts, sessions, users, verifications } from './db/schema';
import { getDatabase } from './db/client';
import { databaseMode } from './db/database-mode';
import {
  getAuthSettings,
  getGoogleOAuthSettings,
  getTurnstileSettings,
} from './system-config';
import { resolveTrustedOrigins } from '@/lib/frontend-integration';
import { sendEmail } from './email-delivery';
import { sendWhatsAppOtp, sendWhatsAppRecoveryOtp } from './whatsapp';
import { isWhatsAppDeliveryUnconfirmed } from './whatsapp-delivery';
import { DEFAULT_STORE_NAME } from '@/lib/store-branding';
import { syntheticEmailForPhone } from '@/lib/synthetic-email';

const createAuth = (secret: string) => {
  const settings = getAuthSettings();
  const google = getGoogleOAuthSettings();
  const turnstile = getTurnstileSettings();
  // The captcha plugin is optional, so the plugin list is chosen as a whole
  // rather than spread conditionally: a spread widens the array and better-auth
  // then loses the inferred plugin types, including `phoneNumber` on the user.
  const phoneNumberPlugin = phoneNumber({
    requireVerification: true,
    phoneNumberValidator: (phoneNumber) =>
      /^\+[1-9]\d{7,14}$/.test(phoneNumber),
    signUpOnVerification: {
      getTempEmail: (phoneNumber) => syntheticEmailForPhone(phoneNumber),
      getTempName: () => `Pengguna ${DEFAULT_STORE_NAME}`,
    },
    sendOTP: async ({ phoneNumber, code }) => {
      try { await sendWhatsAppOtp(phoneNumber, code); }
      catch (error) {
        // The plugin already stored the code. Keep verification open without resending.
        if (!isWhatsAppDeliveryUnconfirmed(error)) throw error;
      }
    },
    // Without this hook the plugin stores the reset code but never sends it.
    sendPasswordResetOTP: async ({ phoneNumber, code }) => {
      try { await sendWhatsAppRecoveryOtp('password', phoneNumber, code); }
      catch (error) {
        if (!isWhatsAppDeliveryUnconfirmed(error)) throw error;
      }
    },
  });
  // Native clients (Android) cannot keep a cookie jar in sync with the API
  // host, so they send the session token as a bearer token instead. Web
  // clients keep using cookies; this hook only runs when Authorization is
  // present, so enabling it changes nothing for the browser flow.
  const bearerPlugin = bearer();
  const turnstileConfigured = Boolean(turnstile.siteKey && turnstile.secretKey);
  return betterAuth({
    appName: DEFAULT_STORE_NAME,
    baseURL: {
      allowedHosts: resolveTrustedOrigins(settings.baseUrl, settings.trustedOrigins).map((origin) => new URL(origin).host),
      fallback: settings.baseUrl,
    },
    advanced: { trustedProxyHeaders: false, useSecureCookies: settings.baseUrl.startsWith('https:') },
    trustedOrigins: async () => {
      const current = getAuthSettings();
      return resolveTrustedOrigins(current.baseUrl, current.trustedOrigins);
    },
    secret,
    socialProviders: google.enabled && google.clientId && google.clientSecret
      ? {
          google: {
            clientId: google.clientId,
            clientSecret: google.clientSecret,
          },
        }
      : {},
    account: {
      accountLinking: {
        disableImplicitLinking: true,
        allowDifferentEmails: true,
      },
    },
    plugins: turnstileConfigured
      ? [captcha({
          provider: 'cloudflare-turnstile',
          secretKey: turnstile.secretKey,
          endpoints: [
            '/sign-in/email',
            '/sign-in/phone-number',
            '/sign-in/social',
            '/sign-up/email',
          ],
          expectedAction: 'auth',
          allowedHostnames: turnstile.allowedHostnames,
        }), bearerPlugin, phoneNumberPlugin]
      : [bearerPlugin, phoneNumberPlugin],
    // Explicit rather than inherited: better-auth only enables rate limiting in
    // production by default, and a staging box must not be brute-forceable.
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/phone-number': { window: 300, max: 10 },
        '/sign-in/email': { window: 300, max: 10 },
        '/sign-in/social': { window: 300, max: 10 },
        '/link-social': { window: 600, max: 5 },
        '/sign-up/email': { window: 300, max: 5 },
        '/phone-number/send-otp': { window: 600, max: 3 },
        '/phone-number/verify': { window: 600, max: 10 },
        '/phone-number/request-password-reset': { window: 600, max: 3 },
        '/phone-number/reset-password': { window: 600, max: 5 },
        '/request-password-reset': { window: 600, max: 3 },
        '/reset-password': { window: 600, max: 5 },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const [counter] = await getDatabase()
              .update(accountIdCounter)
              .set({ nextValue: sql`${accountIdCounter.nextValue} + 1` })
              .where(eq(accountIdCounter.id, 1))
              .returning({ allocated: sql<number>`${accountIdCounter.nextValue} - 1` });
            const publicId = formatAccountId(counter?.allocated);
            return { data: { ...user, publicId, image: user.image ?? `icon:${randomInt(23)}` } };
          },
        },
      },
      session: {
        create: {
          before: async (session, context) => {
            const existingDeviceId = await context?.getSignedCookie('ppob-device-id', secret);
            if (existingDeviceId && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(existingDeviceId)) {
              return { data: { ...session, deviceId: existingDeviceId } };
            }

            const deviceId = randomUUID();
            if (context) {
              await context.setSignedCookie('ppob-device-id', deviceId, secret, {
                httpOnly: true,
                maxAge: 60 * 60 * 24 * 365,
                path: '/',
                sameSite: 'lax',
                secure: settings.baseUrl.startsWith('https:'),
              });
            }
            return { data: { ...session, deviceId } };
          },
        },
      },
    },
    database: drizzleAdapter(getDatabase(), {
      provider: databaseMode === 'postgres' ? 'pg' : 'sqlite',
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
      },
    }),
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      disableSessionRefresh: true,
      additionalFields: {
        deviceId: {
          type: 'string',
          required: false,
          input: false,
        },
        lastActivityAt: {
          type: 'number',
          required: false,
          input: false,
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
      sendResetPassword: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          subject: `Reset kata sandi ${DEFAULT_STORE_NAME}`,
          text: `Gunakan tautan berikut untuk mengatur ulang kata sandi akun Anda:\n\n${url}\n\nJika Anda tidak meminta reset, abaikan email ini.`,
        });
      },
      // A phone-number reset means the buyer lost control of the account, so
      // every existing session must be revoked.
      revokeSessionsOnPasswordReset: true,
    },
    emailVerification: {
      sendOnSignUp: false,
      sendOnSignIn: false,
      sendVerificationEmail: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          subject: `Verifikasi email ${DEFAULT_STORE_NAME}`,
          text: `Verifikasi alamat email Anda dengan membuka tautan berikut:\n\n${url}\n\nJika Anda tidak meminta verifikasi, abaikan email ini.`,
        });
      },
    },
    user: {
      changeEmail: {
        enabled: true,
        // Phone-only accounts start with an unverified synthetic email; the new
        // address still needs to pass the verification link before it qualifies.
        updateEmailWithoutVerification: true,
      },
      additionalFields: {
        publicId: { type: 'string', required: false, input: false },
        role: {
          type: 'string',
          required: false,
          input: false,
          defaultValue: 'user',
        },
        balance: {
          type: 'number',
          required: false,
          input: false,
          defaultValue: 0,
        },
        commissionBalance: {
          type: 'number',
          required: false,
          input: false,
          defaultValue: 0,
        },
      },
    },
  });
};

type AuthInstance = ReturnType<typeof createAuth>;
let authInstance: AuthInstance | undefined;

export function getAuth(): AuthInstance {
  if (authInstance) return authInstance;

  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error('Set BETTER_AUTH_SECRET before using authentication');
  }

  authInstance = createAuth(secret);
  return authInstance;
}

export function refreshAuthConfig() {
  authInstance = undefined;
}
