// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import { EnrichmentScreen } from "@/components/enrich/EnrichmentScreen";
import { createCaptureItem } from "@/application/capture";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

let databaseName: string;

beforeEach(() => {
  databaseName = `lexi-enrich-ui-${crypto.randomUUID()}`;
});

afterEach(async () => {
  cleanup();
  await deleteLexiDatabase(databaseName);
});

async function seedCapture(sourceText: string): Promise<string> {
  const db = await openLexiDatabase({ name: databaseName });
  const result = await createCaptureItem(db, { sourceText });
  db.close();
  if (!result.ok) throw new Error("fixture capture failed");
  return result.value.id;
}

function renderEnrich() {
  return render(
    <DatabaseProvider databaseName={databaseName}>
      <EnrichmentScreen />
    </DatabaseProvider>,
  );
}

function responseFor(captureId: string): string {
  return JSON.stringify({
    format: "lexi-enrichment",
    schemaVersion: 1,
    results: [
      {
        captureId,
        label: "air conditioner",
        entries: [
          {
            language: "zh",
            writtenForm: "空调",
            reading: "kōngtiáo",
            meaning: "air conditioner",
          },
        ],
        examples: [
          { language: "zh", text: "空调坏了。", translation: "The air conditioner is broken." },
        ],
        relationships: [],
      },
    ],
  });
}

async function paste(user: ReturnType<typeof userEvent.setup>, text: string) {
  const area = screen.getByLabelText("Pasted enrichment JSON");
  await user.click(area);
  await user.paste(text);
}

describe("the enrichment screen", () => {
  it("says there is nothing to enrich on an empty inbox", async () => {
    renderEnrich();
    expect(
      await screen.findByText(/nothing to enrich yet/i),
    ).toBeDefined();
  });

  it("offers a prompt once captures exist", async () => {
    await seedCapture("空调");
    renderEnrich();

    expect(await screen.findByText(/1 captures are waiting/i)).toBeDefined();

    const button = screen.getByRole("button", { name: /copy the prompt/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });

  it("produces a readable prompt, not a JSON payload", async () => {
    const id = await seedCapture("空调");
    const user = userEvent.setup();
    renderEnrich();

    await screen.findByText(/1 captures are waiting/i);
    await user.click(screen.getByRole("button", { name: /copy the prompt/i }));

    const output = (await screen.findByLabelText("Enrichment prompt")) as HTMLTextAreaElement;
    const text = output.value;

    expect(text.trimStart().startsWith("{")).toBe(false);
    expect(text).toContain(id);
    expect(text).toContain("空调");
    expect(text).toMatch(/WORDS TO ENRICH \(1\)/);
  });

  it("asks for Japanese and Korean with their own pronunciation", async () => {
    await seedCapture("空调");
    const user = userEvent.setup();
    renderEnrich();

    await screen.findByText(/1 captures are waiting/i);
    await user.click(screen.getByRole("button", { name: /copy the prompt/i }));

    const output = (await screen.findByLabelText("Enrichment prompt")) as HTMLTextAreaElement;
    expect(output.value).toMatch(/zh, ja and ko/);
    expect(output.value).toMatch(/Japanese or Korean equivalent/);
    expect(output.value).toMatch(/kana/);
    expect(output.value).toMatch(/Revised Romanisation/);
    expect(output.value).toMatch(/tone marks/);
    expect(output.value).toMatch(/never bei4/);
  });

  it("copies the prompt to the clipboard when it can", async () => {
    await seedCapture("空调");
    const user = userEvent.setup();
    renderEnrich();

    await screen.findByText(/1 captures are waiting/i);
    await user.click(screen.getByRole("button", { name: /copy the prompt/i }));

    expect(await screen.findByText(/copied a prompt for 1 captures/i)).toBeDefined();
    expect(await navigator.clipboard.readText()).toMatch(/lexi-enrichment/);
  });

  it("reports when the clipboard is unavailable instead of failing silently", async () => {
    await seedCapture("空调");
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockRejectedValue(new Error("blocked"));

    renderEnrich();
    await screen.findByText(/1 captures are waiting/i);
    await user.click(screen.getByRole("button", { name: /copy the prompt/i }));

    expect(await screen.findByText(/blocked the clipboard/i)).toBeDefined();
    writeText.mockRestore();
  });

  it("disables the check button until something is pasted", async () => {
    await seedCapture("空调");
    renderEnrich();

    await screen.findByText(/1 captures are waiting/i);
    expect(
      (screen.getByRole("button", { name: /check the response/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("rejects malformed JSON without writing anything", async () => {
    await seedCapture("空调");
    const user = userEvent.setup();
    renderEnrich();

    await screen.findByText(/1 captures are waiting/i);
    await paste(user, "{ this is not json");
    await user.click(screen.getByRole("button", { name: /check the response/i }));

    expect(await screen.findByText(/not valid JSON/i)).toBeDefined();
    expect(screen.queryByRole("button", { name: /apply to my vocabulary/i })).toBeNull();
  });

  it("rejects a response for a capture that is not in the batch", async () => {
    await seedCapture("空调");
    const user = userEvent.setup();
    renderEnrich();

    await screen.findByText(/1 captures are waiting/i);
    await paste(user, responseFor("cap_invented"));
    await user.click(screen.getByRole("button", { name: /check the response/i }));

    expect(await screen.findByText(/LEXI-REF-001/)).toBeDefined();
    expect(screen.queryByRole("button", { name: /apply to my vocabulary/i })).toBeNull();
  });

  it("strips a markdown code fence around the JSON", async () => {
    const id = await seedCapture("空调");
    const user = userEvent.setup();
    renderEnrich();

    await screen.findByText(/1 captures are waiting/i);
    await paste(user, "```json\n" + responseFor(id) + "\n```");
    await user.click(screen.getByRole("button", { name: /check the response/i }));

    expect(await screen.findByRole("button", { name: /apply to my vocabulary/i })).toBeDefined();
  });

  it("previews the change before writing", async () => {
    const id = await seedCapture("空调");
    const user = userEvent.setup();
    renderEnrich();

    await screen.findByText(/1 captures are waiting/i);
    await paste(user, responseFor(id));
    await user.click(screen.getByRole("button", { name: /check the response/i }));

    expect(await screen.findByText(/1 results covering 1 concepts/i)).toBeDefined();
    expect(screen.getByText(/Chinese 1, Japanese 0, Korean 0/)).toBeDefined();
    expect(screen.getByText("air conditioner")).toBeDefined();
  });

  it("applies the response and clears the inbox", async () => {
    const id = await seedCapture("空调");
    const user = userEvent.setup();
    renderEnrich();

    await screen.findByText(/1 captures are waiting/i);
    await paste(user, responseFor(id));
    await user.click(screen.getByRole("button", { name: /check the response/i }));
    await screen.findByRole("button", { name: /apply to my vocabulary/i });
    await user.click(screen.getByRole("button", { name: /apply to my vocabulary/i }));

    expect(await screen.findByText(/^Applied$/)).toBeDefined();
    expect(
      screen.getByText(/1 concepts, 1 language entries, 1 examples, 0 relationships/),
    ).toBeDefined();

    const db = await openLexiDatabase({ name: databaseName });
    const entries = await db.run((stores) => stores.languageEntries.all());
    const concepts = await db.run((stores) => stores.concepts.all());
    const examples = await db.run((stores) => stores.examples.all());
    db.close();

    expect(entries).toHaveLength(1);
    expect(entries[0]?.writtenForm).toBe("空调");
    expect(entries[0]?.reading).toBe("kōngtiáo");
    expect(concepts).toHaveLength(1);
    expect(examples).toHaveLength(1);

    await waitFor(() => {
      expect(screen.getByText(/nothing to enrich yet/i)).toBeDefined();
    });
  });
});
