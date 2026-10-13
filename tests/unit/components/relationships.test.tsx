// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import { RelationshipsScreen } from "@/components/relationships/RelationshipsScreen";
import { deleteLexiDatabase, openLexiDatabase } from "@/infrastructure/indexeddb/database";

let databaseName: string;

const AT = "2026-10-13T09:00:00.000Z";

beforeEach(() => {
  databaseName = `lexi-rel-ui-${crypto.randomUUID()}`;
});

afterEach(async () => {
  cleanup();
  await deleteLexiDatabase(databaseName);
});

async function seedConcept(id: string, label: string, writtenForm: string): Promise<void> {
  const db = await openLexiDatabase({ name: databaseName });
  await db.run(async (stores) => {
    await stores.concepts.put({ id, label, notes: "", tags: [], createdAt: AT, updatedAt: AT });
    await stores.languageEntries.put({
      id: `ent_${id}`,
      conceptId: id,
      language: "zh",
      writtenForm,
      reading: "",
      meaning: label,
      notes: "",
      createdAt: AT,
      updatedAt: AT,
    });
  });
  db.close();
}

function renderScreen() {
  return render(
    <DatabaseProvider databaseName={databaseName}>
      <RelationshipsScreen />
    </DatabaseProvider>,
  );
}

/** Waits for the pickers to hold real concepts, not just for the form to exist. */
async function waitForPickers(): Promise<void> {
  await waitFor(() => {
    const from = screen.getByLabelText("From") as HTMLSelectElement;
    expect(from.options.length).toBeGreaterThan(1);
  });
}

describe("the relationships screen", () => {
  it("explains that it needs two concepts before it can link anything", async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText(/at least two concepts/i)).toBeDefined();
    });
    expect(screen.queryByLabelText("From")).toBeNull();
  });

  it("offers a picker for each concept once two exist", async () => {
    await seedConcept("cpt_a", "solve", "解决");
    await seedConcept("cpt_b", "deal with", "处理");

    renderScreen();

    await waitForPickers();
    expect(screen.getByLabelText("How they relate")).toBeDefined();
    expect(screen.getByLabelText("To")).toBeDefined();
  });

  it("adds a symmetric relationship and lists it once", async () => {
    await seedConcept("cpt_a", "solve", "解决");
    await seedConcept("cpt_b", "deal with", "处理");

    const user = userEvent.setup();
    renderScreen();

    await waitForPickers();

    await user.selectOptions(screen.getByLabelText("From"), "cpt_a");
    await user.selectOptions(screen.getByLabelText("How they relate"), "synonym");
    await user.selectOptions(screen.getByLabelText("To"), "cpt_b");
    await user.click(screen.getByRole("button", { name: /add the relationship/i }));

    await waitFor(() => {
      expect(screen.getByText("1 relationship")).toBeDefined();
    });
    // A symmetric link reads both ways, so it gets the double connector.
    expect(screen.getByLabelText("links")).toBeDefined();
    expect(screen.getByText("solve")).toBeDefined();
    expect(screen.getByText("deal with")).toBeDefined();
  });

  it("writes both sides of a paired relationship", async () => {
    await seedConcept("cpt_a", "complete", "完成");
    await seedConcept("cpt_b", "get done", "搞定");

    const user = userEvent.setup();
    renderScreen();

    await waitForPickers();

    await user.selectOptions(screen.getByLabelText("From"), "cpt_a");
    await user.selectOptions(screen.getByLabelText("How they relate"), "formal_variant");
    await user.selectOptions(screen.getByLabelText("To"), "cpt_b");
    await user.click(screen.getByRole("button", { name: /add the relationship/i }));

    await waitFor(() => {
      expect(screen.getByText("2 relationships")).toBeDefined();
    });
    expect(screen.getAllByText("Formal variant").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Informal variant").length).toBeGreaterThan(0);
  });

  it("refuses to relate a concept to itself and says why", async () => {
    await seedConcept("cpt_a", "solve", "解决");
    await seedConcept("cpt_b", "deal with", "处理");

    const user = userEvent.setup();
    renderScreen();

    await waitForPickers();

    await user.selectOptions(screen.getByLabelText("From"), "cpt_a");
    await user.selectOptions(screen.getByLabelText("To"), "cpt_a");
    await user.click(screen.getByRole("button", { name: /add the relationship/i }));

    await waitFor(() => {
      expect(screen.getByText(/cannot be related to itself/i)).toBeDefined();
    });
    expect(screen.getByText("0 relationships")).toBeDefined();
  });

  it("refuses a duplicate and keeps the first one", async () => {
    await seedConcept("cpt_a", "solve", "解决");
    await seedConcept("cpt_b", "deal with", "处理");

    const user = userEvent.setup();
    renderScreen();

    await waitForPickers();

    await user.selectOptions(screen.getByLabelText("From"), "cpt_a");
    await user.selectOptions(screen.getByLabelText("How they relate"), "related");
    await user.selectOptions(screen.getByLabelText("To"), "cpt_b");
    await user.click(screen.getByRole("button", { name: /add the relationship/i }));

    await waitFor(() => {
      expect(screen.getByText("1 relationship")).toBeDefined();
    });

    await user.click(screen.getByRole("button", { name: /add the relationship/i }));

    await waitFor(() => {
      expect(screen.getByText(/already links those two concepts/i)).toBeDefined();
    });
    expect(screen.getByText("1 relationship")).toBeDefined();
  });

  it("removes a relationship", async () => {
    await seedConcept("cpt_a", "solve", "解决");
    await seedConcept("cpt_b", "deal with", "处理");

    const user = userEvent.setup();
    renderScreen();

    await waitForPickers();

    await user.selectOptions(screen.getByLabelText("From"), "cpt_a");
    await user.selectOptions(screen.getByLabelText("How they relate"), "contrast");
    await user.selectOptions(screen.getByLabelText("To"), "cpt_b");
    await user.click(screen.getByRole("button", { name: /add the relationship/i }));

    await waitFor(() => {
      expect(screen.getByText("1 relationship")).toBeDefined();
    });

    await user.click(screen.getByRole("button", { name: /remove this relationship/i }));

    await waitFor(() => {
      expect(screen.getByText("0 relationships")).toBeDefined();
    });
  });

  it("filters the list by type", async () => {
    await seedConcept("cpt_a", "solve", "解决");
    await seedConcept("cpt_b", "deal with", "处理");

    const user = userEvent.setup();
    renderScreen();

    await waitForPickers();

    await user.selectOptions(screen.getByLabelText("From"), "cpt_a");
    await user.selectOptions(screen.getByLabelText("How they relate"), "synonym");
    await user.selectOptions(screen.getByLabelText("To"), "cpt_b");
    await user.click(screen.getByRole("button", { name: /add the relationship/i }));

    await waitFor(() => {
      expect(screen.getByText("1 relationship")).toBeDefined();
    });

    await user.selectOptions(screen.getByLabelText("Filter by type"), "contrast");

    await waitFor(() => {
      expect(screen.getByText("0 relationships")).toBeDefined();
    });
  });

  it("shows the description of the chosen type", async () => {
    await seedConcept("cpt_a", "solve", "解决");
    await seedConcept("cpt_b", "deal with", "处理");

    const user = userEvent.setup();
    renderScreen();

    await waitFor(() => {
      expect(screen.getByLabelText("How they relate")).toBeDefined();
    });

    await user.selectOptions(screen.getByLabelText("How they relate"), "antonym");

    await waitFor(() => {
      expect(screen.getByText(/opposite meanings/i)).toBeDefined();
    });
  });
});
