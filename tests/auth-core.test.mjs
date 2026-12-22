import test from "node:test";
import assert from "node:assert/strict";
import {
  validateEmail,
  validateSupabaseConfig,
  resolveRedirectUrl,
  sanitizeDiscordAvatarUrl,
  extractDiscordProfile,
  extractUserProfile,
  parseOAuthErrorFromUrl,
  createAuthController
} from "../js/auth-core.js";

test("validateEmail accepts valid addresses and rejects invalid ones", () => {
  assert.deepEqual(validateEmail("  Scout@Example.COM "), {
    ok: true,
    email: "scout@example.com",
    message: ""
  });
  assert.equal(validateEmail("").ok, false);
  assert.equal(validateEmail("not-an-email").ok, false);
  assert.equal(validateEmail("user@domain").ok, false);
  assert.equal(validateEmail("a b@example.com").ok, false);
});

test("validateSupabaseConfig rejects placeholder values and does not simulate login", () => {
  const res = validateSupabaseConfig({
    supabaseUrl: "https://YOUR-PROJECT-REF.supabase.co",
    supabasePublishableKey: "sb_publishable_YOUR_PUBLISHABLE_KEY",
    emailEnabled: false
  });
  assert.equal(res.ok, false);
  assert.equal(res.reason, "placeholder");
});

test("validateSupabaseConfig rejects sb_secret_ and service_role JWT keys", () => {
  const secretRes = validateSupabaseConfig({
    supabaseUrl: "https://abcdef123456.supabase.co",
    supabasePublishableKey: "sb_secret_not_allowed_in_browser"
  });
  assert.equal(secretRes.ok, false);
  assert.equal(secretRes.reason, "secret_key_detected");

  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url");
  const jwtSecretRes = validateSupabaseConfig({
    supabaseUrl: "https://abcdef123456.supabase.co",
    supabasePublishableKey: `${header}.${payload}.sig`
  });
  assert.equal(jwtSecretRes.ok, false);
  assert.equal(jwtSecretRes.reason, "secret_key_detected");
});

test("validateSupabaseConfig accepts valid HTTPS Supabase URL, publishable key, and emailEnabled flag", () => {
  const res = validateSupabaseConfig({
    supabaseUrl: "https://paldoxsuvdemo.supabase.co/",
    supabasePublishableKey: "sb_publishable_abc1234567890",
    redirectTo: "https://example.github.io/paldoxsuv-site/",
    emailEnabled: true
  });
  assert.equal(res.ok, true);
  assert.equal(res.url, "https://paldoxsuvdemo.supabase.co");
  assert.equal(res.key, "sb_publishable_abc1234567890");
  assert.equal(res.emailEnabled, true);
});

test("resolveRedirectUrl preserves GitHub Pages subpath and strips index.html", () => {
  assert.equal(
    resolveRedirectUrl("", {
      origin: "https://user.github.io",
      pathname: "/paldoxsuv-site/index.html"
    }),
    "https://user.github.io/paldoxsuv-site/"
  );

  assert.equal(
    resolveRedirectUrl("https://custom.example/callback", {
      origin: "https://user.github.io",
      pathname: "/paldoxsuv-site/"
    }),
    "https://custom.example/callback"
  );
});

test("sanitizeDiscordAvatarUrl allows only official Discord HTTPS hosts", () => {
  assert.equal(
    sanitizeDiscordAvatarUrl("https://cdn.discordapp.com/avatars/12345/abc.png"),
    "https://cdn.discordapp.com/avatars/12345/abc.png"
  );
  assert.equal(sanitizeDiscordAvatarUrl("javascript:alert(1)"), null);
  assert.equal(sanitizeDiscordAvatarUrl("http://cdn.discordapp.com/avatars/1/a.png"), null);
  assert.equal(sanitizeDiscordAvatarUrl("https://evil.example/avatar.png"), null);
});

test("extractUserProfile parses Discord metadata and Email magic-link users safely", () => {
  const discordProfile = extractDiscordProfile({
    app_metadata: { provider: "discord" },
    user_metadata: {
      custom_claims: { global_name: "Night\u0007Raider" },
      preferred_username: "nightraider",
      avatar_url: "https://cdn.discordapp.com/avatars/999/hash.webp",
      provider_id: "123456789012345678"
    }
  });

  assert.equal(discordProfile.displayName, "NightRaider");
  assert.equal(discordProfile.handle, "@nightraider");
  assert.equal(discordProfile.avatarUrl, "https://cdn.discordapp.com/avatars/999/hash.webp");
  assert.equal(discordProfile.initials, "NI");
  assert.equal(discordProfile.providerId, "ID ···5678");
  assert.equal(discordProfile.providerLabel, "Профиль Discord");

  const emailProfile = extractUserProfile({
    email: "raider@example.com",
    app_metadata: { provider: "email" },
    user_metadata: {}
  });
  assert.equal(emailProfile.displayName, "raider@example.com");
  assert.equal(emailProfile.avatarUrl, null);
  assert.equal(emailProfile.initials, "RA");
  assert.equal(emailProfile.providerId, "Email Magic Link");
  assert.equal(emailProfile.providerLabel, "Аккаунт Email");
});

test("parseOAuthErrorFromUrl detects access_denied and generic errors", () => {
  assert.equal(
    parseOAuthErrorFromUrl("?error=access_denied&error_description=User+cancelled", ""),
    "Вход был отменён или ссылка истекла."
  );
  assert.equal(
    parseOAuthErrorFromUrl("", "#error=server_error&error_description=OAuth+failed"),
    "OAuth failed"
  );
  assert.equal(parseOAuthErrorFromUrl("", ""), null);
});

test("createAuthController stays unconfigured on placeholder keys and blocks Discord and Email", async () => {
  let createClientCalled = false;

  const controller = createAuthController({
    config: {
      supabaseUrl: "https://YOUR-PROJECT-REF.supabase.co",
      supabasePublishableKey: "sb_publishable_YOUR_PUBLISHABLE_KEY",
      emailEnabled: false
    },
    createClient: () => {
      createClientCalled = true;
      return {};
    },
    locationLike: { origin: "http://127.0.0.1:4173", pathname: "/" },
    onStateChange: () => {}
  });

  await controller.init();
  assert.equal(createClientCalled, false);
  assert.equal(controller.getState().status, "unconfigured");

  const discordRes = await controller.signInWithDiscord();
  assert.equal(discordRes.ok, false);
  assert.equal(discordRes.reason, "unconfigured");

  const emailRes = await controller.signInWithEmail("test@example.com");
  assert.equal(emailRes.ok, false);
  assert.equal(emailRes.reason, "unconfigured");
});

test("createAuthController blocks signInWithEmail when emailEnabled is false (no OTP calls)", async () => {
  let otpCalled = false;

  const fakeClient = {
    auth: {
      async getSession() {
        return { data: { session: null }, error: null };
      },
      onAuthStateChange() {
        return { data: { subscription: { unsubscribe() {} } } };
      },
      async signInWithOtp() {
        otpCalled = true;
        return { data: {}, error: null };
      }
    }
  };

  const controller = createAuthController({
    config: {
      supabaseUrl: "https://paldoxsuvtest.supabase.co",
      supabasePublishableKey: "sb_publishable_valid_test_key_123",
      emailEnabled: false
    },
    createClient: () => fakeClient,
    locationLike: { origin: "https://user.github.io", pathname: "/paldoxsuv-site/" },
    onStateChange: () => {}
  });

  await controller.init();
  assert.equal(controller.getState().emailStatus, "disabled");

  const res = await controller.signInWithEmail("scout@example.com");
  assert.equal(res.ok, false);
  assert.equal(res.reason, "email_disabled");
  assert.equal(otpCalled, false);
  controller.destroy();
});

test("createAuthController calls real signInWithOtp with exact emailRedirectTo and enforces cooldown", async () => {
  let otpArgs = null;
  let tickCallback = null;
  let cleared = false;

  const fakeClient = {
    auth: {
      async getSession() {
        return { data: { session: null }, error: null };
      },
      onAuthStateChange() {
        return { data: { subscription: { unsubscribe() {} } } };
      },
      async signInWithOtp(args) {
        otpArgs = args;
        return { data: {}, error: null };
      }
    }
  };

  const controller = createAuthController({
    config: {
      supabaseUrl: "https://paldoxsuvtest.supabase.co",
      supabasePublishableKey: "sb_publishable_valid_test_key_123",
      emailEnabled: true
    },
    createClient: () => fakeClient,
    locationLike: { origin: "https://user.github.io", pathname: "/paldoxsuv-site/" },
    onStateChange: () => {},
    cooldownSeconds: 2,
    setIntervalFn: (cb) => {
      tickCallback = cb;
      return 77;
    },
    clearIntervalFn: (id) => {
      if (id === 77) cleared = true;
    }
  });

  await controller.init();

  const invalidRes = await controller.signInWithEmail("bad-email");
  assert.equal(invalidRes.ok, false);
  assert.equal(invalidRes.reason, "invalid_email");
  assert.equal(otpArgs, null);

  const sendRes = await controller.signInWithEmail("  Survivor@Example.com ");
  assert.equal(sendRes.ok, true);
  assert.deepEqual(otpArgs, {
    email: "survivor@example.com",
    options: { emailRedirectTo: "https://user.github.io/paldoxsuv-site/" }
  });
  assert.equal(controller.getState().emailStatus, "sent");
  assert.equal(controller.getState().emailCooldownRemaining, 2);

  // Повторная отправка во время таймера блокируется
  const blockedRes = await controller.signInWithEmail("survivor@example.com");
  assert.equal(blockedRes.ok, false);
  assert.equal(blockedRes.reason, "cooldown");

  // Симулируем 2 секунды тиков таймера
  tickCallback();
  assert.equal(controller.getState().emailCooldownRemaining, 1);
  tickCallback();
  assert.equal(controller.getState().emailCooldownRemaining, 0);
  assert.equal(cleared, true);

  controller.destroy();
});

test("createAuthController runs real signInWithOAuth({ provider: 'discord' }), session check, and signOut", async () => {
  let oauthArgs = null;
  let authCallback = null;
  let signedOut = false;
  let urlCleaned = false;

  const fakeClient = {
    auth: {
      async getSession() {
        return { data: { session: null }, error: null };
      },
      onAuthStateChange(cb) {
        authCallback = cb;
        return { data: { subscription: { unsubscribe() {} } } };
      },
      async signInWithOAuth(args) {
        oauthArgs = args;
        return { data: { url: "https://discord.com/oauth2/authorize" }, error: null };
      },
      async signOut() {
        signedOut = true;
        return { error: null };
      }
    }
  };

  const controller = createAuthController({
    config: {
      supabaseUrl: "https://paldoxsuvtest.supabase.co",
      supabasePublishableKey: "sb_publishable_valid_test_key_123",
      emailEnabled: false
    },
    createClient: () => fakeClient,
    locationLike: { origin: "https://user.github.io", pathname: "/paldoxsuv-site/" },
    onStateChange: () => {},
    onCleanUrl: () => {
      urlCleaned = true;
    }
  });

  await controller.init();
  assert.equal(controller.getState().status, "signed-out");

  const signInRes = await controller.signInWithDiscord();
  assert.equal(signInRes.ok, true);
  assert.deepEqual(oauthArgs, {
    provider: "discord",
    options: { redirectTo: "https://user.github.io/paldoxsuv-site/" }
  });

  authCallback("SIGNED_IN", {
    user: {
      app_metadata: { provider: "discord" },
      user_metadata: {
        full_name: "WastelandScout",
        avatar_url: "https://cdn.discordapp.com/avatars/42/avatar.png",
        provider_id: "9876543210"
      }
    }
  });

  assert.equal(urlCleaned, true);
  assert.equal(controller.getState().status, "signed-in");
  assert.equal(controller.getState().profile.displayName, "WastelandScout");

  const signOutRes = await controller.signOut();
  assert.equal(signOutRes.ok, true);
  assert.equal(signedOut, true);
  assert.equal(controller.getState().status, "signed-out");
  assert.equal(controller.getState().profile, null);

  controller.destroy();
});
