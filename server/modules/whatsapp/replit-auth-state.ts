import { Client } from "@replit/object-storage";
import {
  BufferJSON,
  initAuthCreds,
  proto,
  type AuthenticationState,
  type SignalDataType,
  type SignalDataTypeMap,
} from "@whiskeysockets/baileys";

type StorageResult<T> =
  | { ok: true; value: T }
  | { ok: false; error?: { message?: string; statusCode?: number } };

type WhatsAppAuthStorage = Pick<Client, "delete" | "downloadAsText" | "list" | "uploadFromText">;

const DEFAULT_NAMESPACE = "tuwaiq/whatsapp/production/auth-state/v1";
const MISSING = Symbol("missing-auth-value");

function storageValue<T>(operation: string, result: StorageResult<T>): T {
  if (result.ok) return result.value;
  const status = result.error?.statusCode;
  throw new Error(`Replit App Storage ${operation} failed${status ? ` (${status})` : ""}.`);
}

function encodeSegment(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decodeSegment(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

function deserializeAppStateKey<T extends SignalDataType>(
  type: T,
  value: SignalDataTypeMap[T],
): SignalDataTypeMap[T] {
  if (type === "app-state-sync-key" && value) {
    const record = value as unknown as Record<string, unknown>;
    return proto.Message.AppStateSyncKeyData.fromObject(record) as unknown as SignalDataTypeMap[T];
  }
  return value;
}

export async function createReplitWhatsAppAuthState(
  storage: WhatsAppAuthStorage = new Client(),
  namespace = DEFAULT_NAMESPACE,
): Promise<{
  state: AuthenticationState;
  saveCreds: () => Promise<void>;
  clearAll: () => Promise<void>;
}> {
  const prefix = namespace.replace(/\/+$/, "");
  if (!prefix || prefix.includes("..") || !/^[A-Za-z0-9._/-]+$/.test(prefix)) {
    throw new Error("WhatsApp auth storage namespace is invalid.");
  }

  const credentialsObject = `${prefix}/creds.json`;
  const keysPrefix = `${prefix}/keys/`;
  const keyCache = new Map<string, unknown | typeof MISSING>();
  const pendingOperations = new Map<string, Promise<void>>();
  let clearing = false;

  const serializeObjectOperation = async (
    objectName: string,
    operation: () => Promise<void>,
    allowDuringClear = false,
  ): Promise<void> => {
    if (clearing && !allowDuringClear) {
      throw new Error("WhatsApp authentication state is being reset.");
    }
    const previous = pendingOperations.get(objectName) ?? Promise.resolve();
    const current = previous.catch(() => {}).then(async () => {
      if (clearing && !allowDuringClear) {
        throw new Error("WhatsApp authentication state is being reset.");
      }
      await operation();
    });
    pendingOperations.set(objectName, current);
    try {
      await current;
    } finally {
      if (pendingOperations.get(objectName) === current) pendingOperations.delete(objectName);
    }
  };

  const readJson = async (objectName: string): Promise<unknown | null> => {
    const result = await storage.downloadAsText(objectName) as StorageResult<string>;
    if (!result.ok) {
      if (result.error?.statusCode === 404) return null;
      const status = result.error?.statusCode;
      throw new Error(`Replit App Storage read failed${status ? ` (${status})` : ""}.`);
    }
    try {
      return JSON.parse(result.value, BufferJSON.reviver);
    } catch {
      throw new Error("Stored WhatsApp authentication data is invalid.");
    }
  };

  const uploadJson = async (objectName: string, value: unknown): Promise<void> => {
    const result = await storage.uploadFromText(
      objectName,
      JSON.stringify(value, BufferJSON.replacer),
      { compress: true },
    ) as StorageResult<null>;
    storageValue("write", result);
  };

  const listNames = async (objectPrefix: string): Promise<string[]> => {
    const result = await storage.list({ prefix: objectPrefix, maxResults: 10_000 }) as StorageResult<Array<{ name: string }>>;
    return storageValue("list", result).map((object) => object.name);
  };

  const deleteObject = async (objectName: string): Promise<void> => {
    const result = await storage.delete(objectName, { ignoreNotFound: true }) as StorageResult<null>;
    storageValue("delete", result);
  };

  const writeJson = (objectName: string, value: unknown) =>
    serializeObjectOperation(objectName, () => uploadJson(objectName, value));

  const removeObject = (objectName: string, allowDuringClear = false) =>
    serializeObjectOperation(objectName, () => deleteObject(objectName), allowDuringClear);

  const credsValue = await readJson(credentialsObject);
  const creds = (credsValue ?? initAuthCreds()) as AuthenticationState["creds"];

  const objectNameForKey = (type: SignalDataType, id: string) =>
    `${keysPrefix}${encodeSegment(type)}/${encodeSegment(id)}.json`;

  const listKeyIds = async (type: SignalDataType): Promise<string[]> => {
    const typePrefix = `${keysPrefix}${encodeSegment(type)}/`;
    const names = await listNames(typePrefix);
    return names
      .filter((name) => name.startsWith(typePrefix) && name.endsWith(".json"))
      .map((name) => decodeSegment(name.slice(typePrefix.length, -".json".length)))
      .sort();
  };

  const readKey = async <T extends SignalDataType>(type: T, id: string): Promise<SignalDataTypeMap[T] | undefined> => {
    const objectName = objectNameForKey(type, id);
    if (keyCache.has(objectName)) {
      const cached = keyCache.get(objectName);
      return cached === MISSING ? undefined : cached as SignalDataTypeMap[T];
    }
    const value = await readJson(objectName);
    if (value === null) {
      keyCache.set(objectName, MISSING);
      return undefined;
    }
    const decoded = deserializeAppStateKey(type, value as SignalDataTypeMap[T]);
    keyCache.set(objectName, decoded);
    return decoded;
  };

  const state: AuthenticationState = {
    creds,
    keys: {
      get: async <T extends SignalDataType>(type: T, ids: string[]) => {
        const values: Partial<Record<string, SignalDataTypeMap[T]>> = {};
        await Promise.all(ids.map(async (id) => {
          const value = await readKey(type, id);
          if (value !== undefined) values[id] = value;
        }));
        return values as Record<string, SignalDataTypeMap[T]>;
      },
      set: async (data) => {
        for (const category in data) {
          const type = category as SignalDataType;
          const values = data[type] as Record<string, SignalDataTypeMap[SignalDataType] | null> | undefined;
          if (!values) continue;
          for (const [id, value] of Object.entries(values)) {
            const objectName = objectNameForKey(type, id);
            if (value === null) {
              await serializeObjectOperation(objectName, async () => {
                await deleteObject(objectName);
                keyCache.set(objectName, MISSING);
              });
            } else {
              await serializeObjectOperation(objectName, async () => {
                await uploadJson(objectName, value);
                keyCache.set(objectName, value);
              });
            }
          }
        }
      },
      clear: async () => {
        if (clearing) throw new Error("WhatsApp authentication state is being reset.");
        const names = await listNames(keysPrefix);
        await Promise.all(names.map((name) => removeObject(name)));
        keyCache.clear();
      },
      list: async function* <T extends SignalDataType>(type: T) {
        for (const id of await listKeyIds(type)) {
          const value = await readKey(type, id);
          if (value !== undefined) yield [id, value] as const;
        }
      },
      listIds: async function* (type) {
        for (const id of await listKeyIds(type)) yield id;
      },
    },
  };

  return {
    state,
    saveCreds: () => writeJson(credentialsObject, creds),
    clearAll: async () => {
      if (clearing) throw new Error("WhatsApp authentication state reset is already running.");
      clearing = true;
      try {
        await Promise.all(Array.from(pendingOperations.values(), (operation) => operation.catch(() => {})));
        const names = await listNames(`${prefix}/`);
        await Promise.all(
          Array.from(new Set([...names, credentialsObject]))
            .map((name) => removeObject(name, true)),
        );
        keyCache.clear();
      } finally {
        clearing = false;
      }
    },
  };
}
