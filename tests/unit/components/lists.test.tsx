// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import { addToList, createList } from "@/application/lists";
import { ListsScreen } from "@/components/lists/ListsScreen";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

const AT = "2026-10-21T09:00:00.000Z";
let databaseName: string;

beforeEach(async () => {
  databaseName = `lexi-lists-ui-${crypto.randomUUID()}`;
  const db = await openLexiDatabase({ name: databaseName });
  await db.run(async (stores) => {
    for (const [id, form, label] of [
      ["cpt_tea", "茶", "tea"],
      ["cpt_water", "水", "water"],
    ] as const) {
      await stores.concepts.put({ id, label, notes: "", tags: [], createdAt: AT, updatedAt: AT });
      await stores.languageEntries.put({
        id: `ent_${id}`,
        conceptId: id,
        language: "zh",
        writtenForm: form,
        reading: "",
        meaning: label,
        notes: "",
        createdAt: AT,
        updatedAt: AT,
      });
    }
  });
  db.close();
});

afterEach(async () => {
  cleanup();
  await deleteLexiDatabase(databaseName);
});

function renderScreen() {
  return render(
    <DatabaseProvider databaseName={databaseName}>
      <ListsScreen />
    </DatabaseProvider>,
  );
}

describe("the lists screen", () => {
  it("creates a list, adds words, reorders them and links to a review", async () => {
    const user = userEvent.setup();
    renderScreen();

    await screen.findByText(/No lists yet/);
    await user.type(screen.getByLabelText("New list name"), "Drinks");
    await user.click(screen.getByRole("button", { name: "Create" }));

    await screen.findByRole("heading", { name: "Drinks" });
    await user.type(screen.getByLabelText("Add words"), "water");
    await user.click(await within(await screen.findByRole("list", { name: "Matching words" })).findByText("water"));

    await user.clear(screen.getByLabelText("Add words"));
    await user.type(screen.getByLabelText("Add words"), "tea");
    await user.click(await within(await screen.findByRole("list", { name: "Matching words" })).findByText("tea"));

    await screen.findByRole("button", { name: "Move tea up" });
    await user.click(screen.getByRole("button", { name: "Move tea up" }));

    await waitFor(() => {
      const items = screen.getAllByRole("listitem").filter((item) => item.textContent?.match(/^\d/));
      expect(items.map((item) => item.textContent?.slice(0, 2))).toEqual(["1茶", "2水"]);
    });

    const review = screen.getByRole("link", { name: /review this list/i });
    expect(review.getAttribute("href")).toMatch(/^\/review\?list=/);
  });

  it("archives a list with an undo", async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByText(/No lists yet/);
    await user.type(screen.getByLabelText("New list name"), "Travel");
    await user.click(screen.getByRole("button", { name: "Create" }));
    await screen.findByRole("heading", { name: "Travel" });

    await user.click(screen.getByRole("button", { name: "Archive this list" }));
    await screen.findByText(/Archived Travel/);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    await screen.findByRole("heading", { name: "Travel" });
  });

  it("adds the words of a pasted list, reports the missing ones, and undoes", async () => {
    const user = userEvent.setup();
    renderScreen();

    await screen.findByText(/No lists yet/);
    await user.type(screen.getByLabelText("New list name"), "HSK 1");
    await user.click(screen.getByRole("button", { name: "Create" }));
    await screen.findByRole("heading", { name: "HSK 1" });

    await user.click(screen.getByRole("button", { name: "Paste a word list" }));
    await user.click(screen.getByLabelText(/Paste a word list, such as HSK 3.0 Level 4/));
    await user.paste("1. 茶 chá tea\n2. 水 shuǐ water\n3. 咖啡 kāfēi coffee");
    await user.click(screen.getByRole("button", { name: "Add matching words" }));

    const status = await screen.findByRole("status");
    expect(status.textContent).toMatch(/Added 2 words/);
    expect(status.textContent).toMatch(/1 not in your vocabulary yet: 咖啡/);
    await screen.findByRole("button", { name: "Remove tea from the list" });

    await user.click(within(status).getByRole("button", { name: "Undo" }));
    await screen.findByText(/This list is empty/);
  });

  it("sends the missing words of a paste to the Inbox", async () => {
    const user = userEvent.setup();
    renderScreen();

    await screen.findByText(/No lists yet/);
    await user.type(screen.getByLabelText("New list name"), "HSK 3.0 Level 4");
    await user.click(screen.getByRole("button", { name: "Create" }));
    await screen.findByRole("heading", { name: "HSK 3.0 Level 4" });

    await user.click(screen.getByRole("button", { name: "Paste a word list" }));
    await user.click(screen.getByLabelText(/Paste a word list, such as HSK 3.0 Level 4/));
    await user.paste("茶\n爱情 àiqíng\n安排 ānpái");
    await user.click(screen.getByRole("button", { name: "Add matching words" }));

    await user.click(await screen.findByRole("button", { name: "Send 2 to the Inbox" }));
    expect((await screen.findByText(/Sent 2 to the Inbox/)).textContent).toMatch(/Open the Inbox/);
    expect(screen.queryByRole("button", { name: /Send 2 to the Inbox/ })).toBeNull();
  });

  it("opens the list named in the link", async () => {
    const db = await openLexiDatabase({ name: databaseName });
    await createList(db, { name: "Alpha" });
    const target = await createList(db, { name: "Zulu" });
    db.close();
    if (!target.ok) throw new Error("could not create list");

    window.history.replaceState(null, "", `/lists?list=${target.value.id}`);
    try {
      renderScreen();
      await screen.findByRole("heading", { name: "Zulu" });
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("adds a whole HSK 3.0 level from the bundled packs, and undoes it", async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.click(await screen.findByRole("button", { name: "Add an HSK 3.0 level" }));
    const levels = await screen.findByRole("list", { name: "HSK 3.0 levels" });
    expect(within(levels).getAllByRole("listitem")).toHaveLength(7);
    await user.click(within(levels).getByRole("button", { name: "Add HSK 3.0 Level 1" }));

    const status = await screen.findByText(/Added HSK 3\.0 Level 1: [\d,]+ new words/);
    await screen.findByRole("heading", { name: "HSK 3.0 Level 1" });
    expect(within(levels).getByRole("link", { name: "Review" }).getAttribute("href")).toMatch(/^\/review\?list=/);

    await user.click(within(status.closest("[role=status]") as HTMLElement).getByRole("button", { name: "Undo" }));
    await within(levels).findByRole("button", { name: "Add HSK 3.0 Level 1" });
    await screen.findByText(/No lists yet/);
  });

  it("keeps the HSK levels folded away, and loads nothing about them until asked", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const user = userEvent.setup();
      renderScreen();
      const toggle = await screen.findByRole("button", { name: "Add an HSK 3.0 level" });
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(screen.queryByRole("list", { name: "HSK 3.0 levels" })).toBeNull();
      expect(fetchSpy.mock.calls.some(([url]) => String(url).includes("/packs/"))).toBe(false);

      await user.click(toggle);
      await screen.findByRole("list", { name: "HSK 3.0 levels" });
      expect(fetchSpy.mock.calls.some(([url]) => String(url).includes("/packs/hsk3/index.json"))).toBe(true);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("fills in Japanese and Korean for a list's words through a pasted AI reply", async () => {
    const db = await openLexiDatabase({ name: databaseName });
    const list = await createList(db, { name: "Drinks" });
    if (!list.ok) throw new Error("could not create list");
    await addToList(db, list.value.id, ["cpt_tea"]);
    db.close();

    const user = userEvent.setup();
    renderScreen();
    await user.click(await screen.findByRole("button", { name: /Add Japanese & Korean \(1 word missing\)/ }));
    await user.click(screen.getByRole("button", { name: "Copy the prompt for 1 word" }));
    expect((screen.getByLabelText("Prompt for the AI tool") as HTMLTextAreaElement).value).toContain("id: cpt_tea");

    await user.click(screen.getByLabelText("The AI's reply"));
    await user.paste(
      JSON.stringify({
        format: "lexi-enrichment",
        schemaVersion: 1,
        results: [
          {
            captureId: "cpt_tea",
            entries: [
              { language: "ja", writtenForm: "お茶", reading: "おちゃ", meaning: "tea" },
              { language: "ko", writtenForm: "차", reading: "cha", meaning: "tea" },
            ],
          },
        ],
      }),
    );
    await user.click(screen.getByRole("button", { name: "Check" }));
    await user.click(await screen.findByRole("button", { name: "Add 2 Japanese and Korean entries" }));

    await screen.findByText(/Filled in 1 word: 2 new entries.*This list is complete/);
    await screen.findByText("お茶");
  });

  it("offers all the missing words or the next 100 when there are more than 100", async () => {
    const db = await openLexiDatabase({ name: databaseName });
    const ids: string[] = [];
    await db.run(async (stores) => {
      for (let index = 0; index < 101; index += 1) {
        const id = `cpt_many_${index}`;
        ids.push(id);
        await stores.concepts.put({ id, label: id, notes: "", tags: [], createdAt: AT, updatedAt: AT });
        await stores.languageEntries.put({
          id: `ent_${id}`,
          conceptId: id,
          language: "zh",
          writtenForm: String.fromCodePoint(0x4e00 + index),
          reading: "",
          meaning: "",
          notes: "",
          createdAt: AT,
          updatedAt: AT,
        });
      }
    });
    const list = await createList(db, { name: "Big" });
    if (!list.ok) throw new Error("could not create list");
    await addToList(db, list.value.id, ids);
    db.close();

    const user = userEvent.setup();
    renderScreen();
    await user.click(await screen.findByRole("button", { name: /Add Japanese & Korean \(101 words missing\)/ }));
    expect(screen.getByRole("radio", { name: "Next 100" })).toHaveProperty("checked", true);
    screen.getByRole("button", { name: "Copy the prompt for 100 words" });

    await user.click(screen.getByRole("radio", { name: "All 101" }));
    screen.getByRole("button", { name: "Copy the prompt for 101 words" });
    screen.getByText(/A long reply can be cut off/);
  });
});
