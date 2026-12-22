import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  PROFILE_TABLE,
  validateSurvivorProfile,
  createProfileController
} from "../js/profile-core.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATION_PATH = join(__dirname, "..", "supabase", "migrations", "001_player_profiles.sql");

function createMockSupabaseProfilesClient(initialRows = {}, options = {}) {
  const rows = new Map(Object.entries(initialRows));
  const calls = [];
  let failNextSave = Boolean(options.failNextSave);

  const client = {
    calls,
    setFailNextSave(flag) {
      failNextSave = Boolean(flag);
    },
    from(table) {
      assert.equal(table, PROFILE_TABLE);

      return {
        select(columns) {
          return {
            eq(col, val) {
              assert.equal(col, "user_id");
              return {
                async maybeSingle() {
                  calls.push({ op: "select", table, columns, userId: val });
                  if (options.returnForeignUserId) {
                    return {
                      data: {
                        user_id: options.returnForeignUserId,
                        callsign: "ForeignLeak"
                      },
                      error: null
                    };
                  }
                  const found = rows.get(val) || null;
                  return { data: found ? { ...found } : null, error: null };
                }
              };
            }
          };
        },

        upsert(payload, upsertOpts) {
          return {
            select(columns) {
              return {
                async single() {
                  calls.push({ op: "upsert", table, payload: { ...payload }, upsertOpts, columns });
                  if (failNextSave) {
                    failNextSave = false;
                    return { data: null, error: { message: "RLS policy violation or network error" } };
                  }
                  const stored = {
                    ...payload,
                    updated_at: "2026-12-22T20:30:00.000Z"
                  };
                  rows.set(payload.user_id, stored);
                  return { data: { ...stored }, error: null };
                }
              };
            }
          };
        },

        update(payload) {
          return {
            eq(col, val) {
              assert.equal(col, "user_id");
              return {
                select(columns) {
                  return {
                    async single() {
                      calls.push({ op: "update", table, userId: val, payload: { ...payload }, columns });
                      if (failNextSave) {
                        failNextSave = false;
                        return { data: null, error: { message: "Database temporarily unavailable" } };
                      }
                      const existing = rows.get(val) || { user_id: val };
                      const stored = {
                        ...existing,
                        ...payload,
                        user_id: val,
                        updated_at: "2026-12-22T20:35:00.000Z"
                      };
                      rows.set(val, stored);
                      return { data: { ...stored }, error: null };
                    }
                  };
                }
              };
            }
          };
        }
      };
    }
  };

  return client;
}

test("validateSurvivorProfile validates callsign, optional Roblox username, and enums", () => {
  const valid = validateSurvivorProfile({
    callsign: "  Plum_Scout 07 ",
    roblox_username: "Paldox_Player99",
    preferred_language: "ru",
    playstyle: "explore",
    region: "europe",
    prep_callsign_set: true,
    prep_roblox_added: true,
    prep_style_chosen: true,
    prep_privacy_reviewed: false
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.data.callsign, "Plum_Scout 07");
  assert.equal(valid.data.roblox_username, "Paldox_Player99");

  // Empty callsign & roblox_username allowed
  const emptyOptional = validateSurvivorProfile({
    callsign: "",
    roblox_username: "",
    preferred_language: "en",
    playstyle: "build",
    region: "na"
  });
  assert.equal(emptyOptional.ok, true);

  // Invalid callsign length (1 char)
  const shortCallsign = validateSurvivorProfile({
    callsign: "A",
    roblox_username: "",
    preferred_language: "ru",
    playstyle: "solo",
    region: "europe"
  });
  assert.equal(shortCallsign.ok, false);
  assert.ok(shortCallsign.errors.callsign);

  // Invalid Roblox username (Cyrillic / spaces / too short)
  const badRoblox = validateSurvivorProfile({
    callsign: "Ghost",
    roblox_username: "ab",
    preferred_language: "ru",
    playstyle: "solo",
    region: "europe"
  });
  assert.equal(badRoblox.ok, false);
  assert.ok(badRoblox.errors.roblox_username);

  const badRobloxChars = validateSurvivorProfile({
    callsign: "Ghost",
    roblox_username: "bad name!",
    preferred_language: "ru",
    playstyle: "solo",
    region: "europe"
  });
  assert.equal(badRobloxChars.ok, false);
  assert.ok(badRobloxChars.errors.roblox_username);

  // Invalid enum
  const badEnum = validateSurvivorProfile({
    callsign: "Ghost",
    roblox_username: "",
    preferred_language: "de",
    playstyle: "pvp",
    region: "mars"
  });
  assert.equal(badEnum.ok, false);
  assert.ok(badEnum.errors.preferred_language);
  assert.ok(badEnum.errors.playstyle);
  assert.ok(badEnum.errors.region);
});

test("createProfileController makes zero guest calls and respects profilesEnabled: false", async () => {
  const mockClient = createMockSupabaseProfilesClient();

  const disabledController = createProfileController({
    profilesEnabled: false,
    getClient: () => mockClient,
    onStateChange: () => {}
  });

  const guestRes = await disabledController.loadForUser(null);
  assert.equal(guestRes.ok, false);
  assert.equal(guestRes.reason, "unauthenticated");

  const disabledRes = await disabledController.loadForUser("user-111");
  assert.equal(disabledRes.ok, false);
  assert.equal(disabledRes.reason, "profiles_disabled");

  const saveRes = await disabledController.saveDraft({ callsign: "Ghost" });
  assert.equal(saveRes.ok, false);
  assert.equal(saveRes.reason, "profiles_disabled");

  assert.equal(mockClient.calls.length, 0);
});

test("createProfileController binds strictly to auth user_id, uses upsert then update, and restores after reload", async () => {
  const userId = "11111111-1111-4111-8111-111111111111";
  const mockClient = createMockSupabaseProfilesClient();

  const controller1 = createProfileController({
    profilesEnabled: true,
    getClient: () => mockClient,
    onStateChange: () => {}
  });

  const load1 = await controller1.loadForUser(userId);
  assert.equal(load1.ok, true);
  assert.equal(load1.exists, false);
  assert.equal(mockClient.calls[0].op, "select");
  assert.equal(mockClient.calls[0].userId, userId);

  // Попытка подменить user_id в черновике должна игнорироваться
  controller1.updateDraft({
    user_id: "22222222-2222-4222-8222-222222222222",
    callsign: "NightWalker",
    roblox_username: "Night_Walker",
    preferred_language: "en",
    playstyle: "team",
    region: "na",
    prep_callsign_set: true,
    prep_roblox_added: true
  });
  assert.equal(controller1.getState().dirty, true);

  const firstSave = await controller1.saveDraft();
  assert.equal(firstSave.ok, true);
  assert.equal(mockClient.calls[1].op, "upsert");
  assert.equal(mockClient.calls[1].payload.user_id, userId);
  assert.equal(controller1.getState().status, "saved");
  assert.equal(controller1.getState().dirty, false);

  // Повторное сохранение использует update с eq(user_id, auth.uid())
  controller1.updateDraft({ region: "asia", prep_style_chosen: true });
  const secondSave = await controller1.saveDraft();
  assert.equal(secondSave.ok, true);
  assert.equal(mockClient.calls[2].op, "update");
  assert.equal(mockClient.calls[2].userId, userId);

  // Восстановление после перезагрузки (новый экземпляр контроллера)
  const controller2 = createProfileController({
    profilesEnabled: true,
    getClient: () => mockClient,
    onStateChange: () => {}
  });
  const load2 = await controller2.loadForUser(userId);
  assert.equal(load2.ok, true);
  assert.equal(load2.exists, true);
  assert.equal(controller2.getState().savedProfile.callsign, "NightWalker");
  assert.equal(controller2.getState().savedProfile.roblox_username, "Night_Walker");
  assert.equal(controller2.getState().savedProfile.region, "asia");
  assert.equal(controller2.getState().savedProfile.prep_style_chosen, true);
});

test("createProfileController avoids false saves on error, supports resetDraft and clearForSignOut", async () => {
  const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const mockClient = createMockSupabaseProfilesClient({
    [userId]: {
      user_id: userId,
      callsign: "SavedCallsign",
      roblox_username: "Saved_Rbx",
      preferred_language: "ru",
      playstyle: "solo",
      region: "europe",
      prep_callsign_set: true,
      prep_roblox_added: false,
      prep_style_chosen: false,
      prep_privacy_reviewed: false,
      updated_at: "2026-12-22T20:00:00.000Z"
    }
  });

  const controller = createProfileController({
    profilesEnabled: true,
    getClient: () => mockClient,
    onStateChange: () => {}
  });

  await controller.loadForUser(userId);

  controller.updateDraft({ callsign: "UnsavedEdit" });
  mockClient.setFailNextSave(true);

  const failedSave = await controller.saveDraft();
  assert.equal(failedSave.ok, false);
  assert.equal(controller.getState().status, "error");
  // Оптимистичность без ложных сохранений: savedProfile не изменился, draft сохранён для повтора
  assert.equal(controller.getState().savedProfile.callsign, "SavedCallsign");
  assert.equal(controller.getState().draftProfile.callsign, "UnsavedEdit");
  assert.equal(controller.getState().dirty, true);

  // Сброс формы возвращает last confirmed state
  controller.resetDraft();
  assert.equal(controller.getState().draftProfile.callsign, "SavedCallsign");
  assert.equal(controller.getState().dirty, false);

  // Выход полностью очищает состояние в памяти
  controller.clearForSignOut();
  assert.equal(controller.getState().userId, null);
  assert.equal(controller.getState().savedProfile.callsign, "");
  assert.equal(controller.getState().draftProfile.callsign, "");
});

test("createProfileController rejects mismatched foreign user_id from backend", async () => {
  const mockClient = createMockSupabaseProfilesClient(
    {},
    { returnForeignUserId: "99999999-9999-4999-8999-999999999999" }
  );

  const controller = createProfileController({
    profilesEnabled: true,
    getClient: () => mockClient,
    onStateChange: () => {}
  });

  const res = await controller.loadForUser("11111111-1111-4111-8111-111111111111");
  assert.equal(res.ok, false);
  assert.equal(res.reason, "user_mismatch");
  assert.equal(controller.getState().status, "error");
  assert.equal(controller.getState().savedProfile.callsign, "");
});

test("SQL migration 001_player_profiles.sql enforces strict RLS, grants, constraints, and no SECURITY DEFINER", async () => {
  const rawSql = await readFile(MIGRATION_PATH, "utf8");
  const sql = rawSql.replace(/--.*$/gm, "");

  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.player_profiles/i);
  assert.match(sql, /user_id uuid PRIMARY KEY REFERENCES auth\.users\(id\) ON DELETE CASCADE/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /FORCE ROW LEVEL SECURITY/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.player_profiles FROM PUBLIC/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.player_profiles FROM anon/i);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.player_profiles TO authenticated/i);
  assert.match(sql, /USING\s*\(\s*auth\.uid\(\)\s*=\s*user_id\s*\)/i);
  assert.match(sql, /WITH CHECK\s*\(\s*auth\.uid\(\)\s*=\s*user_id\s*\)/i);

  // Запрещённые паттерны в исполняемом SQL
  assert.doesNotMatch(sql, /SECURITY\s+DEFINER/i);
  assert.doesNotMatch(sql, /service_role/i);
  assert.doesNotMatch(sql, /GRANT\s+.*\s+TO\s+anon/i);
  assert.doesNotMatch(sql, /GRANT\s+.*\s+TO\s+PUBLIC/i);
});
