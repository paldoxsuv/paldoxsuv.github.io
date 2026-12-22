import test from "node:test";
import assert from "node:assert/strict";
import {
  validateSupabaseConfig,
  resolveRedirectUrl,
  sanitizeDiscordAvatarUrl,
  extractDiscordProfile,
  parseOAuthErrorFromUrl,
  createAuthController
} from "../js/auth-core.js";

test("validateSupabaseConfig rejects placeholder values and does not simulate login", () => {
  const res = validateSupabaseConfig({
    supabaseUrl: "https://YOUR-PROJECT-REF.supabase.co",
    supabasePublishableKey: "sb_publishable_YOUR_PUBLISHABLE_KEY"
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

test("validateSupabaseConfig accepts valid HTTPS Supabase URL and publishable key", () => {
  const res = validateSupabaseConfig({
    supabaseUrl: "https://paldoxsuvdemo.supabase.co/",
    supabasePublishableKey: "sb_publishable_abc1234567890",
    redirectTo: "https://example.github.io/paldoxsuv-site/"
  });
  assert.equal(res.ok, true);
  assert.equal(res.url, "https://paldoxsuvdemo.supabase.co");
  assert.equal(res.key, "sb_publishable_abc1234567890");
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

test("extractDiscordProfile safely parses Discord metadata and strips control chars", () => {
  const profile = extractDiscordProfile({
    user_metadata: {
      custom_claims: { global_name: "Night\u0007Raider" },
      preferred_username: "nightraider",
      avatar_url: "https://cdn.discordapp.com/avatars/999/hash.webp",
      provider_id: "123456789012345678"
    }
  });

  assert.equal(profile.displayName, "NightRaider");
  assert.equal(profile.handle, "@nightraider");
  assert.equal(profile.avatarUrl, "https://cdn.discordapp.com/avatars/999/hash.webp");
  assert.equal(profile.initials, "NI");
  assert.equal(profile.providerId, "ID ···5678");
});

test("parseOAuthErrorFromUrl detects access_denied and generic errors", () => {
  assert.equal(
    parseOAuthErrorFromUrl("?error=access_denied&error_description=User+cancelled", ""),
    "Вход через Discord был отменён."
  );
  assert.equal(
    parseOAuthErrorFromUrl("", "#error=server_error&error_description=OAuth+failed"),
    "OAuth failed"
  );
  assert.equal(parseOAuthErrorFromUrl("", ""), null);
});

test("createAuthController stays unconfigured on placeholder keys and never simulates login", async () => {
  const states = [];
  let createClientCalled = false;

  const controller = createAuthController({
    config: {
      supabaseUrl: "https://YOUR-PROJECT-REF.supabase.co",
      supabasePublishableKey: "sb_publishable_YOUR_PUBLISHABLE_KEY"
    },
    createClient: () => {
      createClientCalled = true;
      return {};
    },
    locationLike: { origin: "http://127.0.0.1:4173", pathname: "/" },
    onStateChange: (s) => states.push(s)
  });

  await controller.init();
  assert.equal(createClientCalled, false);
  assert.equal(controller.getState().status, "unconfigured");

  const signInResult = await controller.signInWithDiscord();
  assert.equal(signInResult.ok, false);
  assert.equal(signInResult.reason, "unconfigured");
  assert.equal(controller.getState().status, "unconfigured");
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
      supabasePublishableKey: "sb_publishable_valid_test_key_123"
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

  // Имитируем реальный callback от Supabase onAuthStateChange
  authCallback("SIGNED_IN", {
    user: {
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
