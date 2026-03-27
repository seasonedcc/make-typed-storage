import type { StandardSchemaV1 } from "@standard-schema/spec";

/**
 * Structural interface matching the Web Storage API subset.
 * Both `localStorage` and `sessionStorage` satisfy this interface,
 * as does any custom sync storage backend (cookies, in-memory, etc.).
 */
interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Thrown when storage data fails schema validation.
 *
 * @example
 * ```ts
 * try {
 *   typed.strictGet("name")
 * } catch (error) {
 *   if (error instanceof StorageValidationError) {
 *     console.log(error.storageKey) // "user-prefs"
 *     console.log(error.issues)     // [{ message: "Expected string" }]
 *   }
 * }
 * ```
 */
class StorageValidationError extends Error {
  constructor(
    readonly storageKey: string,
    readonly issues: ReadonlyArray<StandardSchemaV1.Issue>,
  ) {
    super(
      `Storage "${storageKey}" validation failed:\n${issues.map((i) => `  - ${i.message}`).join("\n")}`,
    );
    this.name = "StorageValidationError";
  }
}

/**
 * Type-safe storage wrapper returned by {@link makeTypedStorage}.
 *
 * @typeParam T - The shape of the stored data, inferred from the schema.
 */
interface TypedStorage<T extends Record<string, unknown>> {
  /** Read a single key without validation. */
  get<K extends keyof T & string>(key: K): T[K] | undefined;
  /** Read a single key with full schema validation.
   * @throws {StorageValidationError} When stored data fails validation.
   * @throws {TypeError} When an async schema is passed.
   */
  strictGet<K extends keyof T & string>(key: K): T[K];
  /** Write a single key without validation. Use {@link setAll} or {@link merge} for validated writes. */
  set<K extends keyof T & string>(key: K, value: T[K]): void;
  /** Replace all stored data. Validates before writing.
   * @throws {StorageValidationError} When data fails validation.
   * @throws {TypeError} When an async schema is passed.
   */
  setAll(data: T): void;
  /** Read all stored data with validation. Returns `undefined` on failure. */
  getAll(): T | undefined;
  /** Merge partial data with existing stored data. Validates the merged result.
   * @throws {StorageValidationError} When the merged data fails validation.
   * @throws {TypeError} When an async schema is passed.
   */
  merge(data: Partial<T>): void;
  /** Remove the storage key entirely. */
  clear(): void;
  /** Whether the storage key exists. */
  readonly isSet: boolean;
  /** Alias for {@link getAll}. */
  toJSON(): T | undefined;
}

function validate<T>(storageKey: string, schema: StandardSchemaV1<unknown, T>, data: unknown): T {
  const result = schema["~standard"].validate(data);
  if (result instanceof Promise) {
    throw new TypeError("Async schemas are not supported");
  }
  if (result.issues) {
    throw new StorageValidationError(storageKey, result.issues);
  }
  return result.value;
}

function tryValidate<T>(schema: StandardSchemaV1<unknown, T>, data: unknown): T | undefined {
  const result = schema["~standard"].validate(data);
  if (result instanceof Promise) {
    throw new TypeError("Async schemas are not supported");
  }
  if (result.issues) return undefined;
  return result.value;
}

function readRaw(storage: StorageLike, storageKey: string): Record<string, unknown> | undefined {
  const raw = storage.getItem(storageKey);
  if (raw === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return undefined;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

/**
 * Create a type-safe storage wrapper from any
 * {@link https://standardschema.dev/ Standard Schema} compatible schema.
 *
 * @param storageKey - The key used to store data in the storage backend.
 * @param schema - Any Standard Schema (Zod, Valibot, ArkType, etc.)
 * @param storage - A {@link StorageLike} backend (localStorage, sessionStorage, or custom).
 * @returns A {@link TypedStorage} instance with type-safe accessors.
 *
 * @example
 * ```ts
 * import { makeTypedStorage } from "make-typed-storage"
 * import { z } from "zod"
 *
 * const prefs = makeTypedStorage(
 *   "user-prefs",
 *   z.object({ theme: z.enum(["light", "dark"]), lang: z.string() }),
 *   localStorage,
 * )
 *
 * prefs.set("theme", "dark")
 * prefs.get("theme") // "dark"
 * ```
 */
function makeTypedStorage<T extends Record<string, unknown>>(
  storageKey: string,
  schema: StandardSchemaV1<unknown, T>,
  storage: StorageLike,
): TypedStorage<T> {
  return {
    get<K extends keyof T & string>(key: K): T[K] | undefined {
      const data = readRaw(storage, storageKey);
      return data?.[key] as T[K] | undefined;
    },

    strictGet<K extends keyof T & string>(key: K): T[K] {
      const data = readRaw(storage, storageKey);
      return validate(storageKey, schema, data ?? {})[key];
    },

    set<K extends keyof T & string>(key: K, value: T[K]): void {
      const data = readRaw(storage, storageKey) ?? {};
      storage.setItem(storageKey, JSON.stringify({ ...data, [key]: value }));
    },

    setAll(data: T): void {
      validate(storageKey, schema, data);
      storage.setItem(storageKey, JSON.stringify(data));
    },

    getAll(): T | undefined {
      const data = readRaw(storage, storageKey);
      if (data === undefined) return undefined;
      return tryValidate(schema, data);
    },

    merge(data: Partial<T>): void {
      const existing = readRaw(storage, storageKey) ?? {};
      const merged = { ...existing, ...data };
      validate(storageKey, schema, merged);
      storage.setItem(storageKey, JSON.stringify(merged));
    },

    clear(): void {
      storage.removeItem(storageKey);
    },

    get isSet(): boolean {
      return storage.getItem(storageKey) !== null;
    },

    toJSON(): T | undefined {
      return this.getAll();
    },
  };
}

/**
 * Create a type-safe `localStorage` wrapper.
 *
 * @param storageKey - The key used in localStorage.
 * @param schema - Any Standard Schema (Zod, Valibot, ArkType, etc.)
 * @returns A {@link TypedStorage} instance backed by `localStorage`.
 *
 * @example
 * ```ts
 * const prefs = makeLocalStorage("prefs", z.object({ theme: z.string() }))
 * prefs.set("theme", "dark")
 * ```
 */
function makeLocalStorage<T extends Record<string, unknown>>(
  storageKey: string,
  schema: StandardSchemaV1<unknown, T>,
): TypedStorage<T> {
  return makeTypedStorage(storageKey, schema, globalThis.localStorage);
}

/**
 * Create a type-safe `sessionStorage` wrapper.
 *
 * @param storageKey - The key used in sessionStorage.
 * @param schema - Any Standard Schema (Zod, Valibot, ArkType, etc.)
 * @returns A {@link TypedStorage} instance backed by `sessionStorage`.
 *
 * @example
 * ```ts
 * const session = makeSessionStorage("session", z.object({ token: z.string() }))
 * session.set("token", "abc123")
 * ```
 */
function makeSessionStorage<T extends Record<string, unknown>>(
  storageKey: string,
  schema: StandardSchemaV1<unknown, T>,
): TypedStorage<T> {
  return makeTypedStorage(storageKey, schema, globalThis.sessionStorage);
}

export { makeTypedStorage, makeLocalStorage, makeSessionStorage };
export { StorageValidationError };
export type { StorageLike, TypedStorage };
