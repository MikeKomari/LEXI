import "fake-indexeddb/auto";
// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import { VocabularyScreen } from "@/components/vocabulary/VocabularyScreen";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

let databaseName: string;
const AT = "2026-01-01T00:00:00.000Z";

beforeAll(() => {
  // jsdom has no matchMedia; report a wide screen so the panel docks.
  window.matchMedia ??= ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});

async function seed() {
  const db = await openLexiDatabase({ name: databaseName });
  await db.run(async (stores) => {
    const words: [string, string, string, string[]][] = [
      ["study", "学习", "xuéxí", ["school"]],
      ["student", "学生", "xuésheng", ["school"]],
      ["tea", "茶", "chá", ["drink"]],
    ];
    for (const [label, form, reading, tags] of words) {
      await stores.concepts.put({ id: `cpt_${label}`, label, notes: "", tags, createdAt: AT, updatedAt: AT });
      await stores.languageEntries.put({
        id: `ent_${label}`,
        conceptId: `cpt_${label}`,
        language: "zh",
        writtenForm: form,
        reading,
        meaning: label,
        notes: "",
        createdAt: AT,
        updatedAt: AT,
      });
    }
  });
  db.close();
}

beforeEach(async () => {
  databaseName = `lexi-vocab-ui-${crypto.randomUUID()}`;
  await seed();
});

afterEach(async () => {
  cleanup();
  await deleteLexiDatabase(databaseName);
});

function renderScreen() {
  return render(
    <DatabaseProvider databaseName={databaseName}>
      <VocabularyScreen />
    </DatabaseProvider>,
  );
}

describe("the vocabulary screen", () => {
  it("on a phone, opens the word as a sheet that scrolls on its own and holds the list still", async () => {
    const wideMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    try {
      const user = userEvent.setup();
      renderScreen();

      await user.click(await screen.findByRole("button", { name: /学生/ }));
      const sheet = await screen.findByRole("dialog", { name: "Word details" });
      const scroller = sheet.querySelector(".overflow-y-auto");
      expect(scroller).not.toBeNull();
      // .scroll-area stops scrolling below 768 px, which left the sheet stuck on phones.
      expect(scroller!.classList.contains("scroll-area")).toBe(false);
      expect(document.documentElement.style.overflow).toBe("hidden");

      await user.keyboard("{Escape}");
      await waitFor(() => expect(document.documentElement.style.overflow).toBe(""));
    } finally {
      window.matchMedia = wideMatchMedia;
    }
  });

  it("opens a word in the side panel and closes it with Escape", async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.click(await screen.findByRole("button", { name: /学生/ }));
    const panel = await screen.findByRole("complementary", { name: "Word details" });
    expect(await within(panel).findByRole("heading", { name: "student" })).toBeDefined();
    expect(within(panel).getAllByText("学习").length).toBeGreaterThan(0);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("complementary", { name: "Word details" })).toBeNull();
  });

  it("moves to the next word with the arrow keys while the panel is open", async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.click(await screen.findByRole("button", { name: /学生/ }));
    const panel = await screen.findByRole("complementary", { name: "Word details" });
    await within(panel).findByRole("heading", { name: "student" });

    // Rows sort by label: student, study, tea.
    await user.keyboard("{ArrowDown}");
    expect(await within(panel).findByRole("heading", { name: "study" })).toBeDefined();
  });

  it("groups words by tag", async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByRole("button", { name: /学生/ });

    await user.selectOptions(screen.getByLabelText("Group words"), "tag");
    expect(screen.getByRole("button", { name: "school, 2 words" })).toBeDefined();
    expect(screen.getByRole("button", { name: "drink, 1 word" })).toBeDefined();

    await user.click(screen.getByRole("button", { name: "school, 2 words" }));
    expect(screen.queryByRole("button", { name: /学生/ })).toBeNull();
  });

  it("draws the word's links as a graph and opens a node on click", async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.click(await screen.findByRole("button", { name: /学生/ }));
    const panel = await screen.findByRole("complementary", { name: "Word details" });
    const graph = await within(panel).findByRole("group", { name: /student and 1 linked word/ });

    await user.click(within(graph).getByRole("button", { name: /学习, study/ }));
    expect(await within(panel).findByRole("heading", { name: "study" })).toBeDefined();
  });

  it("adds the open word to a list from the panel", async () => {
    const db = await openLexiDatabase({ name: databaseName });
    await db.run((stores) =>
      stores.lists.put({ id: "lst_school", name: "School", description: "", createdAt: AT, updatedAt: AT }),
    );
    db.close();
    const user = userEvent.setup();
    renderScreen();

    await user.click(await screen.findByRole("button", { name: /学生/ }));
    const panel = await screen.findByRole("complementary", { name: "Word details" });
    const toggle = await within(panel).findByRole("button", { name: "School" });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    await user.click(toggle);
    await waitFor(() =>
      expect(within(panel).getByRole("button", { name: "School" }).getAttribute("aria-pressed")).toBe("true"),
    );
  });

  it("archives the open word with an undo, and lists it under Archived", async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.click(await screen.findByRole("button", { name: /学生/ }));
    const panel = await screen.findByRole("complementary", { name: "Word details" });
    await user.click(await within(panel).findByRole("button", { name: "Archive student" }));

    await screen.findByText(/Archived student/);
    await waitFor(() => expect(screen.queryByRole("button", { name: /学生/ })).toBeNull());

    await user.selectOptions(screen.getByLabelText("Show"), "archived");
    expect(await screen.findByRole("button", { name: /学生/ })).toBeDefined();

    await user.selectOptions(screen.getByLabelText("Show"), "active");
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByRole("button", { name: /学生/ })).toBeDefined();
  });
});

describe("bulk edits in the vocabulary screen", () => {
  function rowButtons(): HTMLButtonElement[] {
    return [...document.querySelectorAll<HTMLButtonElement>("[data-row]")];
  }

  it("picks words instead of opening them, and shift-click picks a range", async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByRole("button", { name: /学生/ });

    await user.click(screen.getByRole("button", { name: "Select" }));
    const [first, , third] = rowButtons();
    await user.click(first!);
    expect(screen.queryByRole("complementary", { name: "Word details" })).toBeNull();
    expect(first!.getAttribute("aria-pressed")).toBe("true");

    await user.keyboard("{Shift>}");
    await user.click(third!);
    await user.keyboard("{/Shift}");
    expect(rowButtons().every((button) => button.getAttribute("aria-pressed") === "true")).toBe(true);
    expect(screen.getByText("3 words picked")).toBeDefined();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "Bulk edit" })).toBeNull();
    expect(rowButtons()[0]!.getAttribute("aria-pressed")).toBeNull();
  });

  it("archives the picked words and brings them all back with one undo", async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByRole("button", { name: /学生/ });

    await user.click(screen.getByRole("button", { name: "Select" }));
    await user.click(screen.getByRole("button", { name: /学生/ }));
    await user.click(screen.getByRole("button", { name: /学习/ }));
    await user.click(within(screen.getByRole("group", { name: "Bulk edit" })).getByRole("button", { name: "Archive" }));

    await screen.findByText(/Archived 2 words/);
    await waitFor(() => expect(rowButtons()).toHaveLength(1));

    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(rowButtons()).toHaveLength(3));
  });

  it("tags every picked word, skipping ones that have the tag, and can undo it", async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByRole("button", { name: /学生/ });

    await user.click(screen.getByRole("button", { name: "Select" }));
    await user.click(screen.getByRole("button", { name: "Pick all 3 shown" }));
    await user.type(screen.getByLabelText("Tag"), "drink");
    await user.click(screen.getByRole("button", { name: "Add tag" }));

    await screen.findByText('Added "drink" to 2 words.');
    expect(await screen.findByRole("button", { name: /学生.*school · drink/ })).toBeDefined();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /学生.*school · drink/ })).toBeNull());
  });
});

describe("merging duplicates from the vocabulary screen", () => {
  beforeEach(async () => {
    const db = await openLexiDatabase({ name: databaseName });
    await db.run(async (stores) => {
      await stores.concepts.put({ id: "cpt_pupil", label: "pupil", notes: "", tags: [], createdAt: AT, updatedAt: AT });
      await stores.languageEntries.put({
        id: "ent_pupil",
        conceptId: "cpt_pupil",
        language: "zh",
        writtenForm: "学生",
        reading: "xuésheng",
        meaning: "pupil",
        notes: "",
        createdAt: AT,
        updatedAt: AT,
      });
    });
    db.close();
  });

  it("lists possible duplicates, merges one into the open word, and undoes it", async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByRole("button", { name: /学习/ });

    await user.selectOptions(screen.getByLabelText("Show"), "duplicates");
    await waitFor(() => expect(document.querySelectorAll("[data-row]")).toHaveLength(2));

    await user.click(screen.getByRole("button", { name: /学生.*student/ }));
    const panel = await screen.findByRole("complementary", { name: "Word details" });
    await user.click(await within(panel).findByRole("button", { name: "Merge pupil into student" }));

    await screen.findByText(/Merged pupil into student/);
    await waitFor(() => expect(document.querySelectorAll("[data-row]")).toHaveLength(0));

    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(document.querySelectorAll("[data-row]")).toHaveLength(2));
  });
});
