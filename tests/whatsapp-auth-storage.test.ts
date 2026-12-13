import assert from "node:assert/strict";
import test from "node:test";
import { createReplitWhatsAppAuthState } from "../server/modules/whatsapp/replit-auth-state";

function createMemoryStorage() {
  const objects = new Map<string, string>();
  const storage = {
    async downloadAsText(name: string) {
      const value = objects.get(name);
      return value === undefined
        ? { ok: false as const, error: { statusCode: 404, message: "Not found" } }
        : { ok: true as const, value };
    },
    async uploadFromText(name: string, value: string) {
      objects.set(name, value);
      return { ok: true as const, value: null };
    },
    async delete(name: string) {
      objects.delete(name);
      return { ok: true as const, value: null };
    },
    async list(options?: { prefix?: string }) {
      const prefix = options?.prefix ?? "";
      return {
        ok: true as const,
        value: [...objects.keys()]
          .filter((name) => name.startsWith(prefix))
          .map((name) => ({ name })),
      };
    },
  };
  return { objects, storage };
}

test("Replit App Storage preserves credentials and Baileys keys across worker restarts", async () => {
  const { storage } = createMemoryStorage();
  const storageClient = storage as unknown as Parameters<typeof createReplitWhatsAppAuthState>[0];
  const first = await createReplitWhatsAppAuthState(storageClient, "test/whatsapp");
  first.state.creds.advSecretKey = "persisted-test-credential";
  await first.saveCreds();
  await first.state.keys.set({
    "pre-key": {
      "1": { public: new Uint8Array([1, 2]), private: new Uint8Array([3, 4]) },
    },
  });

  const restarted = await createReplitWhatsAppAuthState(storageClient, "test/whatsapp");
  assert.equal(restarted.state.creds.advSecretKey, "persisted-test-credential");
  const key = (await restarted.state.keys.get("pre-key", ["1"]))["1"];
  assert.deepEqual([...key.public], [1, 2]);
  assert.deepEqual([...key.private], [3, 4]);

  const ids: string[] = [];
  for await (const id of restarted.state.keys.listIds!("pre-key")) ids.push(id);
  assert.deepEqual(ids, ["1"]);
});

test("Replit App Storage deletes removed keys and clears only this WhatsApp namespace", async () => {
  const { objects, storage } = createMemoryStorage();
  objects.set("other-service/keep.json", "keep");
  const storageClient = storage as unknown as Parameters<typeof createReplitWhatsAppAuthState>[0];
  const auth = await createReplitWhatsAppAuthState(storageClient, "test/whatsapp");
  await auth.state.keys.set({
    "pre-key": {
      "1": { public: new Uint8Array([5]), private: new Uint8Array([6]) },
    },
  });
  await auth.state.keys.set({ "pre-key": { "1": null } });
  assert.deepEqual(await auth.state.keys.get("pre-key", ["1"]), {});

  await auth.state.keys.set({ session: { "contact-device": new Uint8Array([7]) } });
  await auth.clearAll();
  assert.equal(objects.size, 1);
  assert.equal(objects.get("other-service/keep.json"), "keep");
});
