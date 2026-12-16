import "fake-indexeddb/auto";
// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import { FlashcardReview } from "@/components/review/FlashcardReview";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

let databaseName: string;
const AT = "2026-01-01T00:00:00.000Z";

async function seed(words: readonly string[]) {
  const db = await openLexiDatabase({ name: databaseName });
  await db.run(async (stores) => {
    for (const word of words) {
      await stores.concepts.put({ id: `cpt_${word}`, label: word, notes: "", tags: [], createdAt: AT, updatedAt: AT });
      await stores.languageEntries.put({
        id: `ent_${word}`,
        conceptId: `cpt_${word}`,
        language: "zh",
        writtenForm: word,
        reading: "",
        meaning: `meaning of ${word}`,
        notes: "",
        createdAt: AT,
        updatedAt: AT,
      });
    }
  });
  db.close();
}

async function ratingCount(): Promise<number> {
  const db = await openLexiDatabase({ name: databaseName });
  const log = await db.read((stores) => stores.reviewLog.since("2000-01-01T00:00:00.000Z"));
  db.close();
  return log.length;
}

beforeEach(() => {
  databaseName = `lexi-review-ui-${crypto.randomUUID()}`;
});

afterEach(async () => {
  cleanup();
  window.localStorage.clear();
  await deleteLexiDatabase(databaseName);
});

function renderReview() {
  return render(
    <DatabaseProvider databaseName={databaseName}>
      <FlashcardReview />
    </DatabaseProvider>,
  );
}

describe("the review screen", () => {
  it("rates a card once even when the key is pressed twice", async () => {
    await seed(["茶", "水"]);
    const user = userEvent.setup();
    renderReview();

    await screen.findByText("Card 1 of 2");
    await user.keyboard(" ");
    await screen.findByText(/^meaning of/);
    await user.keyboard("33");

    await screen.findByText("Card 2 of 2");
    await waitFor(async () => expect(await ratingCount()).toBe(1));
  });

  it("leaves Ctrl+number to the browser", async () => {
    await seed(["茶"]);
    const user = userEvent.setup();
    renderReview();

    await screen.findByText("Card 1 of 1");
    await user.keyboard(" ");
    await screen.findByText("meaning of 茶");
    await user.keyboard("{Control>}1{/Control}");

    expect(screen.getByText("Card 1 of 1")).toBeDefined();
    expect(await ratingCount()).toBe(0);
  });

  it("does not bring a rated card back in the next session", async () => {
    await seed(["茶"]);
    const user = userEvent.setup();
    renderReview();

    await screen.findByText("Card 1 of 1");
    await user.click(screen.getByRole("button", { name: "Show answer" }));
    await user.click(screen.getByRole("button", { name: /good/i }));

    await screen.findByText("Session complete");
    // Stats reload once the rating is written; after that nothing is due.
    await waitFor(() => expect(screen.queryByRole("button", { name: /review \d+ more/i })).toBeNull());
  });

  it("offers to practise cards that are not due yet", async () => {
    await seed(["茶"]);
    const db = await openLexiDatabase({ name: databaseName });
    await db.run((stores) =>
      stores.reviewStates.put({
        languageEntryId: "ent_茶",
        status: "learning",
        mastery: 20,
        dueAt: "2999-01-01T00:00:00.000Z",
        interval: 3,
        repetitions: 1,
        lapses: 0,
        lastReviewedAt: AT,
      }),
    );
    db.close();
    const user = userEvent.setup();
    renderReview();

    await user.click(await screen.findByRole("button", { name: /practise 1 card anyway/i }));
    await screen.findByText("Card 1 of 1");
  });

  it("studies one list chosen from the picker", async () => {
    await seed(["茶", "水", "饭"]);
    const db = await openLexiDatabase({ name: databaseName });
    await db.run(async (stores) => {
      await stores.lists.put({ id: "lst_drinks", name: "Drinks", description: "", createdAt: AT, updatedAt: AT });
      await stores.listMemberships.putMany([
        { listId: "lst_drinks", targetId: "cpt_茶", targetType: "concept", position: 0 },
        { listId: "lst_drinks", targetId: "cpt_水", targetType: "concept", position: 1 },
      ]);
    });
    db.close();
    const user = userEvent.setup();
    renderReview();

    await screen.findByText("Card 1 of 3");
    await screen.findByRole("option", { name: "Drinks (2)" });
    await user.selectOptions(screen.getByLabelText("Study"), "lst_drinks");
    await screen.findByText("Card 1 of 2");
  });

  it("asks for the word from its meaning in recall mode", async () => {
    await seed(["茶"]);
    const user = userEvent.setup();
    renderReview();
    await screen.findByText("Card 1 of 1");

    await user.click(screen.getByRole("button", { name: /session settings/i }));
    await user.click(screen.getByLabelText(/^Recall\./));

    expect(await screen.findByText("meaning of 茶")).toBeDefined();
    expect(screen.queryByText("茶")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show answer" }));
    expect(await screen.findByText("茶")).toBeDefined();
  });

  it("blanks the word in an example in context mode", async () => {
    await seed(["茶"]);
    const db = await openLexiDatabase({ name: databaseName });
    await db.run((stores) =>
      stores.examples.put({
        id: "exm_1",
        languageEntryId: "ent_茶",
        text: "我要一杯茶。",
        translation: "I would like a cup of tea.",
        notes: "",
        position: 0,
        createdAt: AT,
        updatedAt: AT,
      }),
    );
    db.close();
    window.localStorage.setItem("lexi-review-preferences", JSON.stringify({ direction: "context" }));
    const user = userEvent.setup();
    renderReview();

    await screen.findByText("I would like a cup of tea.");
    expect(screen.getByLabelText("blank").textContent).not.toContain("茶");
    await user.keyboard(" ");
    await waitFor(() => expect(screen.getByLabelText("blank").textContent).toBe("茶"));
  });

  it("shows pinyin for linked words and the example on the back of the card", async () => {
    await seed(["功能", "软件"]);
    const db = await openLexiDatabase({ name: databaseName });
    await db.run(async (stores) => {
      await stores.languageEntries.put({
        id: "ent_软件",
        conceptId: "cpt_软件",
        language: "zh",
        writtenForm: "软件",
        reading: "ruǎnjiàn",
        meaning: "software",
        notes: "",
        createdAt: AT,
        updatedAt: AT,
      });
      // A link placeholder: no entry yet, so its pinyin is generated.
      await stores.concepts.put({ id: "cpt_特性", label: "特性", notes: "", tags: [], createdAt: AT, updatedAt: AT });
      for (const [id, target] of [["rel_1", "cpt_软件"], ["rel_2", "cpt_特性"]] as const) {
        await stores.relationships.put({
          id,
          sourceConceptId: "cpt_功能",
          targetConceptId: target,
          type: "related",
          direction: "symmetric",
          note: "",
          createdAt: AT,
          updatedAt: AT,
        });
      }
      await stores.examples.put({
        id: "exm_1",
        languageEntryId: "ent_功能",
        text: "这个软件有很多功能。",
        translation: "This software has many features.",
        notes: "",
        position: 0,
        createdAt: AT,
        updatedAt: AT,
      });
    });
    db.close();
    window.localStorage.setItem("lexi-review-preferences", JSON.stringify({ direction: "recognise" }));
    const user = userEvent.setup();
    renderReview();

    // Find the 功能 card, whose back carries the links and the example.
    await screen.findByText(/Card 1 of/);
    while (!screen.queryByText("功能", { selector: "span.select-none" })) {
      await user.click(screen.getByRole("button", { name: "Show answer" }));
      await user.keyboard("3");
    }
    expect(screen.queryByText("Zhè ge ruǎn jiàn yǒu hěn duō gōng néng.")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show answer" }));

    expect(await screen.findByText("ruǎnjiàn")).toBeDefined();
    expect(await screen.findByText("tèxìng")).toBeDefined();
    const sentence = await screen.findByText("Zhè ge ruǎn jiàn yǒu hěn duō gōng néng.");
    expect(sentence.getAttribute("title")).toMatch(/worked out by LEXI/);
  });

  it("prefers the example's stored pinyin and holds it back until a context card is flipped", async () => {
    await seed(["茶"]);
    const db = await openLexiDatabase({ name: databaseName });
    await db.run((stores) =>
      stores.examples.put({
        id: "exm_1",
        languageEntryId: "ent_茶",
        text: "我要一杯茶。",
        reading: "Wǒ yào yì bēi chá.",
        translation: "I would like a cup of tea.",
        notes: "",
        position: 0,
        createdAt: AT,
        updatedAt: AT,
      }),
    );
    db.close();
    window.localStorage.setItem("lexi-review-preferences", JSON.stringify({ direction: "context" }));
    const user = userEvent.setup();
    renderReview();

    await screen.findByText("I would like a cup of tea.");
    expect(screen.queryByText("Wǒ yào yì bēi chá.")).toBeNull();
    await user.keyboard(" ");
    const reading = await screen.findByText("Wǒ yào yì bēi chá.");
    expect(reading.getAttribute("title")).toBeNull();
  });

  it("brings in no more new cards than the daily setting allows", async () => {
    await seed(["茶", "水", "饭"]);
    window.localStorage.setItem("lexi-review-preferences", JSON.stringify({ newPerDay: 2 }));
    renderReview();
    await screen.findByText("Card 1 of 2");
  });

  it("undoes the last rating and goes back to that card", async () => {
    await seed(["茶", "水"]);
    const user = userEvent.setup();
    renderReview();

    await screen.findByText("Card 1 of 2");
    await user.keyboard(" ");
    await screen.findByText(/^meaning of/);
    await user.keyboard("1");
    await screen.findByText("Card 2 of 2");
    await waitFor(async () => expect(await ratingCount()).toBe(1));

    await user.click(screen.getByRole("button", { name: /undo last rating/i }));
    await screen.findByText("Card 1 of 2");
    await waitFor(async () => expect(await ratingCount()).toBe(0));
  });

  it("pauses new cards while 100 or more reviews are due, and adds them on request", async () => {
    // 100 studied words due now, plus 2 brand-new ones.
    const owed = Array.from({ length: 100 }, (_, index) => String.fromCodePoint(0x4e00 + index));
    await seed([...owed, "茶", "水"]);
    const db = await openLexiDatabase({ name: databaseName });
    await db.run(async (stores) => {
      await stores.reviewStates.putMany(
        owed.map((word) => ({
          languageEntryId: `ent_${word}`,
          status: "review" as const,
          mastery: 40,
          dueAt: AT,
          interval: 3,
          repetitions: 2,
          lapses: 0,
          lastReviewedAt: "2025-12-29T00:00:00.000Z",
        })),
      );
    });
    db.close();

    const user = userEvent.setup();
    renderReview();
    await screen.findByText("Card 1 of 100");
    screen.getByText(/Catching up: 100 reviews are due, so 2 new cards are paused until fewer than 100 are due/);

    await user.click(screen.getByRole("button", { name: "Add new cards anyway" }));
    await screen.findByText("Card 1 of 102");
    expect(screen.queryByText(/Catching up/)).toBeNull();
  });

  it("does not pause new cards below the threshold", async () => {
    await seed(["茶", "水"]);
    renderReview();
    await screen.findByText("Card 1 of 2");
    expect(screen.queryByText(/Catching up/)).toBeNull();
  });

  it("folds the options away during a session and shows them on request", async () => {
    await seed(["茶"]);
    const user = userEvent.setup();
    renderReview();
    await screen.findByText("Card 1 of 1");
    const options = screen.getByRole("button", { name: "Options" });
    expect(options.getAttribute("aria-expanded")).toBe("false");
    // Hidden from phones by class; CSS does not run here, so check the class.
    expect(screen.getByRole("heading", { name: "Review" }).closest("div.max-md\\:hidden")).not.toBeNull();

    await user.click(options);
    expect(screen.getByRole("button", { name: "Options" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("heading", { name: "Review" }).closest("div.max-md\\:hidden")).toBeNull();
  });
});

