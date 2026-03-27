import { describe, expect, test } from "vite-plus/test";
import { z } from "zod/mini";
import type { StorageLike, TypedStorage } from "../src";
import { makeTypedStorage, StorageValidationError } from "../src";

const schema = z.object({
  name: z.string(),
  email: z.string(),
});
type User = z.infer<typeof schema>;

function createMockStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

describe("makeTypedStorage", () => {
  test("set and get individual values", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    typed.set("name", "Alice");
    typed.set("email", "alice@example.com");

    expect(typed.get("name")).toBe("Alice");
    expect(typed.get("email")).toBe("alice@example.com");
  });

  test("get returns undefined when key is not set", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);
    expect(typed.get("name")).toBeUndefined();
  });

  test("get returns undefined when storage key does not exist", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);
    expect(typed.get("email")).toBeUndefined();
  });

  test("strictGet validates and returns value", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    typed.set("name", "Alice");
    typed.set("email", "alice@example.com");
    expect(typed.strictGet("name")).toBe("Alice");
  });

  test("strictGet throws on invalid data", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    storage.setItem("user", JSON.stringify({ name: 123, email: "alice@example.com" }));

    expect(() => typed.strictGet("name")).toThrow();
  });

  test("setAll validates and replaces all data", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    typed.setAll({ name: "Alice", email: "alice@example.com" });

    expect(typed.get("name")).toBe("Alice");
    expect(typed.get("email")).toBe("alice@example.com");
  });

  test("setAll throws on invalid data", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    expect(() => typed.setAll({ name: 123 as unknown as string, email: "a@b.com" })).toThrow();
  });

  test("getAll returns parsed data", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    typed.setAll({ name: "Alice", email: "alice@example.com" });
    expect(typed.getAll()).toEqual({ name: "Alice", email: "alice@example.com" });
  });

  test("getAll returns undefined on validation failure", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    storage.setItem("user", JSON.stringify({ name: 123 }));
    expect(typed.getAll()).toBeUndefined();
  });

  test("getAll returns undefined when storage key is not set", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);
    expect(typed.getAll()).toBeUndefined();
  });

  test("merge combines with existing data", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    typed.setAll({ name: "Alice", email: "alice@example.com" });
    typed.merge({ email: "new@example.com" });

    expect(typed.get("name")).toBe("Alice");
    expect(typed.get("email")).toBe("new@example.com");
  });

  test("merge throws on invalid merged result", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    typed.setAll({ name: "Alice", email: "alice@example.com" });
    expect(() => typed.merge({ name: 123 as unknown as string })).toThrow(StorageValidationError);
  });

  test("clear removes the storage key", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    typed.setAll({ name: "Alice", email: "alice@example.com" });
    typed.clear();

    expect(typed.getAll()).toBeUndefined();
  });

  test("isSet returns true when data exists", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    typed.setAll({ name: "Alice", email: "alice@example.com" });
    expect(typed.isSet).toBe(true);
  });

  test("isSet returns false when no data exists", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);
    expect(typed.isSet).toBe(false);
  });

  test("set writes without validation", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    typed.set("name", "Alice");
    expect(typed.get("name")).toBe("Alice");
    expect(typed.getAll()).toBeUndefined();
  });

  test("throws StorageValidationError on validation failure", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    storage.setItem("user", JSON.stringify({ name: 123, email: "a@b.com" }));

    expect(() => typed.strictGet("name")).toThrow(StorageValidationError);
  });

  test("StorageValidationError has storageKey and issues", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    storage.setItem("user", JSON.stringify({ name: 123, email: "a@b.com" }));

    try {
      typed.strictGet("name");
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(StorageValidationError);
      const validationError = error as StorageValidationError;
      expect(validationError.storageKey).toBe("user");
      expect(validationError.issues).toBeInstanceOf(Array);
      expect(validationError.issues.length).toBeGreaterThan(0);
      expect(validationError.issues[0]!.message).toBeTypeOf("string");
    }
  });

  test("StorageValidationError message includes storage key", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    storage.setItem("user", JSON.stringify({ name: 123, email: "a@b.com" }));

    expect(() => typed.strictGet("name")).toThrow(/Storage "user" validation failed/);
  });

  test("StorageValidationError is instanceof Error", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    storage.setItem("user", JSON.stringify({ name: 123, email: "a@b.com" }));

    expect(() => typed.strictGet("name")).toThrow(Error);
  });

  test("setAll throws StorageValidationError on invalid data", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    expect(() => typed.setAll({ name: 123 as unknown as string, email: "a@b.com" })).toThrow(
      StorageValidationError,
    );
  });

  test("throws TypeError on async schema", () => {
    const asyncSchema = {
      "~standard": {
        version: 1 as const,
        vendor: "test",
        validate: (_value: unknown) => Promise.resolve({ value: {} }),
      },
    };

    const storage = createMockStorage();
    const typed = makeTypedStorage("async", asyncSchema, storage);

    storage.setItem("async", JSON.stringify({ key: "value" }));
    expect(() => typed.getAll()).toThrow(TypeError);
    expect(() => typed.getAll()).toThrow(/Async schemas are not supported/);
  });

  test("toJSON returns validated data", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    typed.setAll({ name: "Alice", email: "alice@example.com" });
    expect(typed.toJSON()).toEqual({ name: "Alice", email: "alice@example.com" });
  });

  test("toJSON returns undefined when storage is not set", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);
    expect(typed.toJSON()).toBeUndefined();
  });

  test("toJSON returns undefined on invalid data", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    storage.setItem("user", JSON.stringify({ name: 123 }));
    expect(typed.toJSON()).toBeUndefined();
  });

  test("handles corrupted JSON in storage gracefully", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    storage.setItem("user", "not valid json{{{");
    expect(typed.getAll()).toBeUndefined();
    expect(typed.get("name")).toBeUndefined();
  });

  test("handles non-object JSON in storage gracefully", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    storage.setItem("user", '"hello"');
    expect(typed.getAll()).toBeUndefined();
  });

  test("isSet returns false after clear", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    typed.setAll({ name: "Alice", email: "alice@example.com" });
    expect(typed.isSet).toBe(true);

    typed.clear();
    expect(typed.isSet).toBe(false);
  });

  test("merge with empty storage creates new data", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("user", schema, storage);

    typed.merge({ name: "Alice", email: "alice@example.com" });
    expect(typed.getAll()).toEqual({ name: "Alice", email: "alice@example.com" });
  });
});

describe("type tests", () => {
  test("get returns T[K] | undefined", () => {
    type Storage = TypedStorage<User>;
    type Result = ReturnType<Storage["get"]>;
    type _assert = Expect<Equal<Result, string | undefined>>;
  });

  test("strictGet returns T[K]", () => {
    type Storage = TypedStorage<User>;
    type _assert = Expect<Equal<ReturnType<Storage["strictGet"]>, string>>;
  });

  test("set accepts correct key-value pairs", () => {
    type Storage = TypedStorage<User>;
    type _assert = Expect<
      Equal<Parameters<Storage["set"]>, [key: "name" | "email", value: string]>
    >;
  });

  test("getAll returns T | undefined", () => {
    type Storage = TypedStorage<User>;
    type _assert = Expect<Equal<ReturnType<Storage["getAll"]>, User | undefined>>;
  });

  test("merge accepts Partial<T>", () => {
    type Storage = TypedStorage<User>;
    type _assert = Expect<Equal<Parameters<Storage["merge"]>, [data: Partial<User>]>>;
  });

  test("toJSON returns T | undefined", () => {
    type Storage = TypedStorage<User>;
    type _assert = Expect<Equal<ReturnType<Storage["toJSON"]>, User | undefined>>;
  });

  test("clear returns void", () => {
    type Storage = TypedStorage<User>;
    type _assert = Expect<Equal<ReturnType<Storage["clear"]>, void>>;
  });

  test("infers output type from schema", () => {
    const storage = createMockStorage();
    const typed = makeTypedStorage("test", schema, storage);
    type _assert = Expect<Equal<typeof typed, TypedStorage<User>>>;
  });
});
