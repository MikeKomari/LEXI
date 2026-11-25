// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import { InboxScreen } from "@/components/inbox/InboxScreen";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";
import { createList, sendMissingToInbox } from "@/application/lists";

let databaseName: string;

beforeEach(() => {
  databaseName = `lexi-ui-${crypto.randomUUID()}`;
});

afterEach(async () => {
  cleanup();
  await deleteLexiDatabase(databaseName);
});

function renderInbox() {
  return render(
    <DatabaseProvider databaseName={databaseName}>
      <InboxScreen />
    </DatabaseProvider>,
  );
}

async function waitForEmptyInbox() {
  await screen.findByText(/no captures here yet/i);
}

/**
 * Types a capture and waits until its row controls exist, which is the point at
 * which the list has re-rendered from IndexedDB. Waiting on the text alone
 * resolves a render earlier and makes the following queries race.
 */
async function capture(user: ReturnType<typeof userEvent.setup>, text: string, tags = "") {
  await user.type(screen.getByLabelText("Chinese text"), text);
  if (tags) {
    await user.type(screen.getByLabelText("Tags"), tags);
  }
  await user.click(screen.getByRole("button", { name: /add to inbox/i }));
  await screen.findByRole("checkbox", { name: `Select ${text}` });
}

describe("the inbox screen", () => {
  it("starts empty with a next step", async () => {
    renderInbox();
    await waitForEmptyInbox();
  });

  it("saves a capture and lists it", async () => {
    const user = userEvent.setup();
    renderInbox();
    await waitForEmptyInbox();

    await capture(user, "空调", "home, hsk4");

    expect(screen.getByRole("checkbox", { name: "Select 空调" })).toBeDefined();
    expect(await screen.findByText("home")).toBeDefined();
    expect(screen.getByText("hsk4")).toBeDefined();
    expect(screen.getByText(/1 capture item/i)).toBeDefined();
  });

  it("clears the composer after a capture", async () => {
    const user = userEvent.setup();
    renderInbox();
    await waitForEmptyInbox();

    await capture(user, "排队");

    await waitFor(() => {
      expect((screen.getByLabelText("Chinese text") as HTMLTextAreaElement).value).toBe("");
    });
  });

  it("rejects an empty capture", async () => {
    const user = userEvent.setup();
    renderInbox();
    await waitForEmptyInbox();

    await user.click(screen.getByRole("button", { name: /add to inbox/i }));

    expect(screen.getByText(/no captures here yet/i)).toBeDefined();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("keeps captures after the screen is unmounted and mounted again", async () => {
    const user = userEvent.setup();
    const first = renderInbox();
    await waitForEmptyInbox();
    await capture(user, "顺便");

    first.unmount();

    renderInbox();
    expect(await screen.findByRole("checkbox", { name: "Select 顺便" })).toBeDefined();
  });

  it("edits a capture in place", async () => {
    const user = userEvent.setup();
    renderInbox();
    await waitForEmptyInbox();
    await capture(user, "空调");

    await user.click(screen.getByRole("button", { name: "Edit 空调" }));

    const editField = (await waitFor(() => {
      const field = document.querySelector("input[id^='edit-text-']") as HTMLInputElement | null;
      if (!field) throw new Error("edit field not rendered");
      return field;
    })) as HTMLInputElement;

    expect(editField.value).toBe("空调");

    await user.clear(editField);
    await user.type(editField, "空调机");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByRole("checkbox", { name: "Select 空调机" })).toBeDefined();
    expect(screen.queryByRole("checkbox", { name: "Select 空调" })).toBeNull();
  });

  it("archives a capture and brings it back", async () => {
    const user = userEvent.setup();
    renderInbox();
    await waitForEmptyInbox();
    await capture(user, "收拾");

    await user.click(screen.getByRole("button", { name: "Archive 收拾" }));
    await waitFor(() => {
      expect(screen.queryByRole("checkbox", { name: "Select 收拾" })).toBeNull();
    });

    await user.click(screen.getByRole("radio", { name: "Archived" }));
    expect(await screen.findByRole("checkbox", { name: "Select 收拾" })).toBeDefined();

    await user.click(screen.getByRole("button", { name: "Restore 收拾" }));
    await waitFor(() => {
      expect(screen.queryByRole("checkbox", { name: "Select 收拾" })).toBeNull();
    });

    await user.click(screen.getByRole("radio", { name: "All" }));
    expect(await screen.findByRole("checkbox", { name: "Select 收拾" })).toBeDefined();
  });

  it("filters by search text", async () => {
    const user = userEvent.setup();
    renderInbox();
    await waitForEmptyInbox();
    await capture(user, "空调");
    await capture(user, "排队");

    await user.type(screen.getByLabelText("Search captures"), "空调");

    await waitFor(() => {
      expect(screen.queryByRole("checkbox", { name: "Select 排队" })).toBeNull();
    });
    expect(screen.getByRole("checkbox", { name: "Select 空调" })).toBeDefined();
  });

  it("selects a batch and can clear it", async () => {
    const user = userEvent.setup();
    renderInbox();
    await waitForEmptyInbox();
    await capture(user, "空调");

    expect(screen.getByText("0 selected")).toBeDefined();

    await user.click(screen.getByRole("checkbox", { name: "Select 空调" }));
    expect(await screen.findByText("1 selected")).toBeDefined();

    await user.click(screen.getByRole("button", { name: /clear selection/i }));
    expect(await screen.findByText("0 selected")).toBeDefined();
  });

  it("enables the batch action only when something is selected", async () => {
    const user = userEvent.setup();
    renderInbox();
    await waitForEmptyInbox();
    await capture(user, "空调");

    expect(
      (screen.getByRole("button", { name: /copy enrichment prompt/i }) as HTMLButtonElement).disabled,
    ).toBe(true);

    await user.click(screen.getByRole("checkbox", { name: "Select 空调" }));

    await waitFor(() => {
      expect(
        (screen.getByRole("button", { name: /copy enrichment prompt/i }) as HTMLButtonElement).disabled,
      ).toBe(false);
    });
  });

  it("selects every word that can still be enriched, and clears them again", async () => {
    const user = userEvent.setup();
    renderInbox();
    await waitForEmptyInbox();
    await capture(user, "空调");
    await capture(user, "排队");

    const selectAll = screen.getByRole("checkbox", { name: "Select all 2 words" });
    await user.click(selectAll);
    expect(await screen.findByText("2 selected")).toBeDefined();
    expect((selectAll as HTMLInputElement).checked).toBe(true);

    await user.click(selectAll);
    expect(await screen.findByText("0 selected")).toBeDefined();
  });

  it("skips a word that is already in the inbox and says so", async () => {
    const user = userEvent.setup();
    renderInbox();
    await waitForEmptyInbox();
    await capture(user, "空调");

    await user.type(screen.getByLabelText("Chinese text"), "空调");
    await user.click(screen.getByRole("button", { name: /add to inbox/i }));

    expect(await screen.findByText(/skipped 1 word/i)).toBeDefined();
    expect(screen.getByText(/空调 already in the inbox/)).toBeDefined();
    expect(screen.getByText(/1 capture item/i)).toBeDefined();
  });

  it("lists words already added to the vocabulary under Added, where they cannot be selected", async () => {
    const seeded = await openLexiDatabase({ name: databaseName });
    const at = "2026-10-11T09:00:00.000Z";
    await seeded.run((stores) =>
      stores.captureItems.put({
        id: "cap-added",
        sourceText: "冰箱",
        language: "zh",
        notes: "",
        tags: [],
        status: "converted",
        batchId: null,
        createdAt: at,
        updatedAt: at,
      }),
    );
    seeded.close();

    const user = userEvent.setup();
    renderInbox();
    await waitForEmptyInbox();

    await user.click(screen.getByRole("radio", { name: "Added" }));
    const row = await screen.findByRole("checkbox", { name: "Select 冰箱" });
    expect((row as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("checkbox", { name: /select all/i })).toBeNull();
  });

  it("offers a batch of 100 when the inbox is large, and shows the list a word joins", async () => {
    const db = await openLexiDatabase({ name: databaseName });
    const list = await createList(db, { name: "HSK 3.0 Level 4" });
    if (!list.ok) throw new Error("could not create list");
    // 120 distinct two-character words.
    const words = Array.from({ length: 120 }, (_, index) => String.fromCodePoint(0x4e00 + index, 0x4e00 + 200 + index));
    await sendMissingToInbox(db, list.value.id, words);
    db.close();

    const user = userEvent.setup();
    renderInbox();
    await user.click(await screen.findByRole("button", { name: "Select the first 100" }));

    const boxes = screen.getAllByRole("checkbox", { name: /^Select (?!all)/ }) as HTMLInputElement[];
    expect(boxes.filter((box) => box.checked)).toHaveLength(100);
    expect(boxes[0]!.checked).toBe(true);
    expect(boxes[119]!.checked).toBe(false);
    expect(screen.getAllByText("HSK 3.0 Level 4").length).toBeGreaterThan(0);
  });

  it("imports a word list into a new list from the Inbox", async () => {
    const user = userEvent.setup();
    renderInbox();
    await waitForEmptyInbox();

    await user.click(screen.getByRole("button", { name: "Import a word list" }));
    await user.type(screen.getByLabelText("New list name"), "HSK 3.0 Level 4");
    await user.click(screen.getByLabelText(/Any layout works/));
    await user.paste("1. 爱情 àiqíng love\n2. 安排 ānpái arrange");
    await user.click(screen.getByRole("button", { name: "Import" }));

    const status = await screen.findByText(/Imported into HSK 3.0 Level 4 \(new list\)/);
    expect(status.closest("[role=status]")?.textContent).toMatch(/2 new words are waiting below/);
    await screen.findByRole("checkbox", { name: "Select 爱情" });
    expect(screen.getByRole("link", { name: "Open the list" }).getAttribute("href")).toMatch(/^\/lists\?list=/);
  });
});
