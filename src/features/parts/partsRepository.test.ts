import { describe, expect, it, vi } from "vitest";
import type { Part } from "../../types/part";
import { createLocalStoragePartsRepository } from "./partsRepository";

const createMemoryStorage = (): Storage => {
  const store = new Map<string, string>();

  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => store.delete(key),
    setItem: (key, value) => store.set(key, value)
  };
};

const samplePart = (overrides: Partial<Part> = {}): Part => ({
  id: "part-1",
  kind: "text",
  title: "導入の問い",
  category: "問い",
  tags: ["世界史", "導入"],
  body: "この時代の人々は何を大切にしていたのだろうか。",
  createdAt: "2026-06-11T00:00:00.000Z",
  updatedAt: "2026-06-11T00:00:00.000Z",
  ...overrides
});

describe("partsRepository", () => {
  it("returns an empty list when localStorage is empty", async () => {
    const repository = createLocalStoragePartsRepository(createMemoryStorage());

    await expect(repository.list()).resolves.toEqual([]);
  });

  it("loads a valid JSON array from localStorage", async () => {
    const storage = createMemoryStorage();
    storage.setItem("sebastian.parts.v0", JSON.stringify([samplePart()]));
    const repository = createLocalStoragePartsRepository(storage);

    await expect(repository.list()).resolves.toEqual([samplePart({ kind: "text" })]);
  });

  it("loads legacy localStorage parts without kind or filePath as text parts", async () => {
    const storage = createMemoryStorage();
    storage.setItem("sebastian.parts.v0", JSON.stringify([samplePart()]));
    const repository = createLocalStoragePartsRepository(storage);

    const parts = await repository.list();

    expect(parts).toEqual([
      expect.objectContaining({
        id: "part-1",
        kind: "text"
      })
    ]);
    expect(parts[0]).not.toHaveProperty("filePath");
  });

  it("returns an empty list and preserves the raw value when localStorage contains broken JSON", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const storage = createMemoryStorage();
    storage.setItem("sebastian.parts.v0", "{broken json");
    const repository = createLocalStoragePartsRepository(storage);

    await expect(repository.list()).resolves.toEqual([]);
    expect(storage.getItem("sebastian.parts.v0")).toBeNull();
    const corruptedKeys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
    expect(corruptedKeys).toEqual([expect.stringMatching(/^sebastian\.parts\.v0\.corrupted\.\d+$/)]);
    expect(storage.getItem(corruptedKeys[0] ?? "")).toBe("{broken json");
    warn.mockRestore();
  });

  it("returns an empty list when localStorage contains JSON that is not an array", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const storage = createMemoryStorage();
    storage.setItem("sebastian.parts.v0", JSON.stringify({ id: "not-array" }));
    const repository = createLocalStoragePartsRepository(storage);

    await expect(repository.list()).resolves.toEqual([]);
    warn.mockRestore();
  });

  it("saves a new part", async () => {
    const storage = createMemoryStorage();
    const repository = createLocalStoragePartsRepository(storage);

    await repository.save(samplePart());

    const reloadedRepository = createLocalStoragePartsRepository(storage);
    await expect(reloadedRepository.list()).resolves.toEqual([samplePart({ kind: "text" })]);
  });

  it("saves and reloads docx parts with their file path", async () => {
    const storage = createMemoryStorage();
    const repository = createLocalStoragePartsRepository(storage);

    await repository.save(
      samplePart({
        kind: "docx",
        title: "新しいWordパーツ",
        body: "",
        filePath: "C:\\AppData\\office-parts\\part-1.docx"
      })
    );

    await expect(repository.list()).resolves.toEqual([
      samplePart({
        kind: "docx",
        title: "新しいWordパーツ",
        body: "",
        filePath: "C:\\AppData\\office-parts\\part-1.docx"
      })
    ]);
  });

  it("updates an existing part by id", async () => {
    const repository = createLocalStoragePartsRepository(createMemoryStorage());
    await repository.save(samplePart());
    await repository.save(samplePart({ title: "更新した問い", updatedAt: "2026-06-11T01:00:00.000Z" }));

    await expect(repository.list()).resolves.toEqual([
      samplePart({ title: "更新した問い", updatedAt: "2026-06-11T01:00:00.000Z" })
    ]);
  });

  it("deletes a part by id", async () => {
    const repository = createLocalStoragePartsRepository(createMemoryStorage());
    await repository.save(samplePart());

    await repository.delete("part-1");

    await expect(repository.list()).resolves.toEqual([]);
  });

  it("searches title and body using the same matching logic as partSearch", async () => {
    const repository = createLocalStoragePartsRepository(createMemoryStorage());
    await repository.save(samplePart({ title: "Period opener" }));
    await repository.save(
      samplePart({
        id: "part-2",
        title: "まとめ文",
        category: "説明",
        tags: ["地理"],
        body: "扇状地の特徴を整理する。",
        createdAt: "2026-06-11T02:00:00.000Z",
        updatedAt: "2026-06-11T02:00:00.000Z"
      })
    );
    await repository.save(
      samplePart({
        id: "part-3",
        title: "資料読解",
        category: "発問",
        tags: ["日本史"],
        body: "史料から読み取れることを書く。",
        createdAt: "2026-06-11T03:00:00.000Z",
        updatedAt: "2026-06-11T03:00:00.000Z"
      })
    );

    await expect(repository.search("PEriod")).resolves.toMatchObject([{ id: "part-1" }]);
    await expect(repository.search("発問")).resolves.toEqual([]);
    await expect(repository.search("地理")).resolves.toEqual([]);
    await expect(repository.search("時代")).resolves.toMatchObject([{ id: "part-1" }]);
    await expect(repository.search("not-found")).resolves.toEqual([]);
  });
});
