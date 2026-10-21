// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import { TransferScreen } from "@/components/transfer/TransferScreen";
import { exportBackup, serializeBackup } from "@/application/backup";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";
import { CONCEPT, ENTRIES } from "../../fixtures/vocabulary";

let databaseName: string;
let sourceName: string;

beforeEach(() => {
  databaseName = `lexi-transfer-ui-${crypto.randomUUID()}`;
  sourceName = `lexi-transfer-src-${crypto.randomUUID()}`;
});

afterEach(async () => {
  cleanup();
  await deleteLexiDatabase(databaseName);
  await deleteLexiDatabase(sourceName);
});

/** A backup file holding the tea concept in three languages. */
async function backupFile(): Promise<File> {
  const source = await openLexiDatabase({ name: sourceName });
  await source.run(async (stores) => {
    await stores.concepts.put(CONCEPT);
    await stores.languageEntries.putMany(ENTRIES);
  });
  const text = serializeBackup(await exportBackup(source));
  source.close();
  return new File([text], "lexi-backup.json", { type: "application/json" });
}

function renderScreen() {
  return render(
    <DatabaseProvider databaseName={databaseName}>
      <TransferScreen />
    </DatabaseProvider>,
  );
}

async function storedConcepts(): Promise<number> {
  const db = await openLexiDatabase({ name: databaseName });
  const count = await db.read((stores) => stores.concepts.count({ includeArchived: true }));
  db.close();
  return count;
}

describe("the import and export screen", () => {
  it("rejects a file that is not a LEXI backup and changes nothing", async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByRole("button", { name: /download backup/i });

    await user.upload(
      screen.getByLabelText("Backup file"),
      new File(["{\"hello\": 1}"], "other.json", { type: "application/json" }),
    );

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      expect.stringMatching(/cannot be restored/),
    );
    expect(screen.queryByRole("button", { name: /merge this backup/i })).toBeNull();
  });

  it("previews a backup and merges it on confirmation", async () => {
    const user = userEvent.setup();
    const file = await backupFile();
    renderScreen();
    await screen.findByRole("button", { name: /download backup/i });

    await user.upload(screen.getByLabelText("Backup file"), file);
    const merge = await screen.findByRole("button", { name: /merge this backup/i });
    expect(await storedConcepts()).toBe(0);

    await user.click(merge);
    await screen.findByText(/Merged\./);
    expect(await storedConcepts()).toBe(1);
  });

  it("asks for confirmation before replacing, and can undo it", async () => {
    const user = userEvent.setup();
    const file = await backupFile();
    renderScreen();
    await screen.findByRole("button", { name: /download backup/i });

    await user.upload(screen.getByLabelText("Backup file"), file);
    await user.click(await screen.findByLabelText(/Replace\./));
    const replace = screen.getByRole("button", { name: /replace with this backup/i });
    expect((replace as HTMLButtonElement).disabled).toBe(true);

    // The confirmation names what is stored, so it appears once the summary has loaded.
    await user.click(await screen.findByLabelText(/I understand/));
    await user.click(replace);
    await screen.findByText(/Restored\./);
    expect(await storedConcepts()).toBe(1);

    await user.click(screen.getByRole("button", { name: /undo the restore/i }));
    await waitFor(() => expect(screen.queryByText(/Restored\./)).toBeNull());
    expect(await storedConcepts()).toBe(0);
  });
});

describe("the CSV import card", () => {
  it("previews a CSV and imports it", async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByText("Language entries");

    const csv = "汉字,Pinyin,Meaning (EN),Japanese Equivalent\n茶,cha2,tea,お茶\n水,shuǐ,water,";
    await user.upload(screen.getByLabelText("CSV file"), new File([csv], "words.csv", { type: "text/csv" }));

    const importButton = await screen.findByRole("button", { name: "Import 2 words" });
    expect(screen.getByText("chá")).toBeDefined();
    expect(await storedConcepts()).toBe(0);

    await user.click(importButton);
    await screen.findByText(/Imported 2 words/);
    expect(await storedConcepts()).toBe(2);
  });
});
