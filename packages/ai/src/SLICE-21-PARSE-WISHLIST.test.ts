import { describe, expect, it } from "vitest";
import type { Setup } from "@safemonth/core";
import { createMockProvider } from "./providers/mock";
import type { RoleRouting } from "./provider";
import { parseWishlist } from "./wishlistParser";

const SETUP: Setup = {
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 30000,
  startMonth: "2026-12",
};

function makeRouting(json: unknown, providerName = "mock-reader", model = "mock-model"): RoleRouting {
  const provider = createMockProvider({
    name: providerName,
    model,
    responses: [{ text: JSON.stringify(json) }],
  });
  return {
    reader: { primary: provider, fallback: provider },
    agent: { primary: provider, fallback: provider },
    constraints: { primary: provider, fallback: provider },
    fees: { primary: provider, fallback: provider },
    drafter: { primary: provider, fallback: provider },
  };
}

describe("Stage D parseWishlist", () => {
  it("WISHPARSE-01: parses English multi-item wishlist with amount, fixed month ('in June'), required flag ('laptop is a must'), and preserves server provenance", async () => {
    const input =
      "laptop RM3,000, phone RM2,000, trip RM1,500 in June, laptop is a must";
    const routing = makeRouting({
      items: [
        {
          name: { value: "laptop", sourceText: "laptop" },
          amount: { value: "RM3,000", sourceText: "RM3,000" },
          earliestMonth: { value: null, sourceText: "" },
          latestMonth: { value: null, sourceText: "" },
          fixedMonth: { value: null, sourceText: "" },
          allowedMethods: { value: null, sourceText: "" },
          allowedTerms: { value: null, sourceText: "" },
          interest: { value: null, sourceText: "" },
          required: { value: "true", sourceText: "laptop is a must" },
          priority: { value: null, sourceText: "" },
        },
        {
          name: { value: "phone", sourceText: "phone" },
          amount: { value: "RM2,000", sourceText: "RM2,000" },
          earliestMonth: { value: null, sourceText: "" },
          latestMonth: { value: null, sourceText: "" },
          fixedMonth: { value: null, sourceText: "" },
          allowedMethods: { value: null, sourceText: "" },
          allowedTerms: { value: null, sourceText: "" },
          interest: { value: null, sourceText: "" },
          required: { value: null, sourceText: "" },
          priority: { value: null, sourceText: "" },
        },
        {
          name: { value: "trip", sourceText: "trip" },
          amount: { value: "RM1,500", sourceText: "RM1,500" },
          earliestMonth: { value: null, sourceText: "" },
          latestMonth: { value: null, sourceText: "" },
          fixedMonth: { value: "June", sourceText: "in June" },
          allowedMethods: { value: null, sourceText: "" },
          allowedTerms: { value: null, sourceText: "" },
          interest: { value: null, sourceText: "" },
          required: { value: null, sourceText: "" },
          priority: { value: null, sourceText: "" },
        },
      ],
      notUnderstood: [],
    });

    const res = await parseWishlist({ input, setup: SETUP, routing });
    expect(res.items).toHaveLength(3);
    expect(res.notUnderstood).toEqual([]);
    expect(res.truncatedCount).toBe(0);
    expect(res.provenance?.role).toBe("reader");

    expect(res.items[0]?.name.value).toBe("laptop");
    expect(res.items[0]?.amountSen.value).toBe(300000);
    expect(res.items[0]?.required.value).toBe(true);

    expect(res.items[1]?.name.value).toBe("phone");
    expect(res.items[1]?.amountSen.value).toBe(200000);
    expect(res.items[1]?.required.value).toBeNull();

    expect(res.items[2]?.name.value).toBe("trip");
    expect(res.items[2]?.amountSen.value).toBe(150000);
    expect(res.items[2]?.earliestMonth.value).toBe("2027-06");
    expect(res.items[2]?.latestMonth.value).toBe("2027-06");
  });

  it("WISHPARSE-02: parses Malay and Chinese variants including month bounds, cash-only/no-instalment, terms, priority, and interest", async () => {
    const msInput =
      "komputer riba RM3,000 wajib tidak sebelum Mac, telefon RM2,000 paling penting tunai sahaja, percutian RM1,500 sebelum Julai 6 bulan";
    const msRes = await parseWishlist({
      input: msInput,
      setup: SETUP,
      routing: makeRouting({
        items: [
          {
            name: { value: "komputer riba", sourceText: "komputer riba" },
            amount: { value: "RM3,000", sourceText: "RM3,000" },
            earliestMonth: { value: "Mac", sourceText: "tidak sebelum Mac" },
            latestMonth: { value: null, sourceText: "" },
            fixedMonth: { value: null, sourceText: "" },
            allowedMethods: { value: null, sourceText: "" },
            allowedTerms: { value: null, sourceText: "" },
            interest: { value: null, sourceText: "" },
            required: { value: "true", sourceText: "wajib" },
            priority: { value: null, sourceText: "" },
          },
          {
            name: { value: "telefon", sourceText: "telefon" },
            amount: { value: "RM2,000", sourceText: "RM2,000" },
            earliestMonth: { value: null, sourceText: "" },
            latestMonth: { value: null, sourceText: "" },
            fixedMonth: { value: null, sourceText: "" },
            allowedMethods: { value: "cash", sourceText: "tunai sahaja" },
            allowedTerms: { value: null, sourceText: "" },
            interest: { value: null, sourceText: "" },
            required: { value: null, sourceText: "" },
            priority: { value: "1", sourceText: "paling penting" },
          },
          {
            name: { value: "percutian", sourceText: "percutian" },
            amount: { value: "RM1,500", sourceText: "RM1,500" },
            earliestMonth: { value: null, sourceText: "" },
            latestMonth: { value: "Julai", sourceText: "sebelum Julai" },
            fixedMonth: { value: null, sourceText: "" },
            allowedMethods: { value: "instalment", sourceText: "6 bulan" },
            allowedTerms: { value: "6", sourceText: "6 bulan" },
            interest: { value: null, sourceText: "" },
            required: { value: null, sourceText: "" },
            priority: { value: null, sourceText: "" },
          },
        ],
        notUnderstood: [],
      }),
    });

    expect(msRes.items).toHaveLength(3);
    expect(msRes.items[0]?.required.value).toBe(true);
    expect(msRes.items[0]?.earliestMonth.value).toBe("2027-03");
    expect(msRes.items[1]?.allowedMethods.value).toEqual(["cash"]);
    expect(msRes.items[1]?.priority.value).toBe(1);
    expect(msRes.items[2]?.latestMonth.value).toBe("2027-07");
    expect(msRes.items[2]?.allowedTerms.value).toEqual([6]);

    const zhInput = "笔记本电脑 RM3,000 必须买 六月, 手机 RM2,000 只用现金 6个月 利息 RM120";
    const zhRes = await parseWishlist({
      input: zhInput,
      setup: SETUP,
      routing: makeRouting({
        items: [
          {
            name: { value: "笔记本电脑", sourceText: "笔记本电脑" },
            amount: { value: "RM3,000", sourceText: "RM3,000" },
            earliestMonth: { value: null, sourceText: "" },
            latestMonth: { value: null, sourceText: "" },
            fixedMonth: { value: "六月", sourceText: "六月" },
            allowedMethods: { value: null, sourceText: "" },
            allowedTerms: { value: null, sourceText: "" },
            interest: { value: null, sourceText: "" },
            required: { value: "true", sourceText: "必须买" },
            priority: { value: null, sourceText: "" },
          },
          {
            name: { value: "手机", sourceText: "手机" },
            amount: { value: "RM2,000", sourceText: "RM2,000" },
            earliestMonth: { value: null, sourceText: "" },
            latestMonth: { value: null, sourceText: "" },
            fixedMonth: { value: null, sourceText: "" },
            allowedMethods: { value: "cash", sourceText: "只用现金" },
            allowedTerms: { value: "6", sourceText: "6个月" },
            interest: { value: "RM120", sourceText: "利息 RM120" },
            required: { value: null, sourceText: "" },
            priority: { value: null, sourceText: "" },
          },
        ],
        notUnderstood: [],
      }),
    });

    expect(zhRes.items).toHaveLength(2);
    expect(zhRes.items[0]?.earliestMonth.value).toBe("2027-06");
    expect(zhRes.items[0]?.required.value).toBe(true);
    expect(zhRes.items[1]?.allowedMethods.value).toEqual(["cash"]);
    expect(zhRes.items[1]?.allowedTerms.value).toEqual([6]);
    expect(zhRes.items[1]?.interestSen.value).toBe(12000);
  });

  it("WISHPARSE-03: gibberish yields zero invented items and preserves unparsed input in notUnderstood", async () => {
    const input = "zqxjkv blorpt flimflam";
    const res = await parseWishlist({
      input,
      setup: SETUP,
      routing: makeRouting({
        items: [
          // Even if a rogue model tries to hallucinate an item, grounding must reject it
          {
            name: { value: "Secret Sofa", sourceText: "Secret Sofa" },
            amount: { value: "RM5,000", sourceText: "RM5,000" },
          },
        ],
        notUnderstood: [],
      }),
    });

    expect(res.items).toEqual([]);
    expect(res.notUnderstood).toEqual([input]);
  });

  it("WISHPARSE-04: caps parsed output at 5 items and reports extra items in truncatedCount and notUnderstood", async () => {
    const input = "A RM100, B RM200, C RM300, D RM400, E RM500, F RM600, G RM700";
    const rawItems = ["A", "B", "C", "D", "E", "F", "G"].map((name, idx) => ({
      name: { value: name, sourceText: name },
      amount: { value: `RM${(idx + 1) * 100}`, sourceText: `RM${(idx + 1) * 100}` },
    }));

    const res = await parseWishlist({
      input,
      setup: SETUP,
      routing: makeRouting({ items: rawItems, notUnderstood: [] }),
    });

    expect(res.items).toHaveLength(5);
    expect(res.items.map((i) => i.name.value)).toEqual(["A", "B", "C", "D", "E"]);
    expect(res.truncatedCount).toBe(2);
    expect(res.notUnderstood.some((n) => n.includes("2"))).toBe(true);
  });

  it("WISHPARSE-05: drops mismatched amount, month, method, term, or required flag back to missing (null)", async () => {
    const input = "laptop RM3,000 in June maybe later";
    const res = await parseWishlist({
      input,
      setup: SETUP,
      routing: makeRouting({
        items: [
          {
            name: { value: "laptop", sourceText: "laptop" },
            // Model hallucinates RM9,000 while sourceText is RM3,000 -> dropped to null
            amount: { value: "RM9,000", sourceText: "RM3,000" },
            // Model outputs August while sourceText is in June -> dropped to null
            fixedMonth: { value: "August", sourceText: "in June" },
            // Model claims cash-only while sourceText has no cash-only cue -> dropped to null
            allowedMethods: { value: "cash", sourceText: "laptop" },
            // Model claims 12 months while sourceText has no term -> dropped to null
            allowedTerms: { value: "12", sourceText: "June" },
            // Model claims required without required keyword in sourceText -> dropped to null
            required: { value: "true", sourceText: "maybe later" },
          },
        ],
        notUnderstood: ["maybe later"],
      }),
    });

    expect(res.items).toHaveLength(1);
    const item = res.items[0]!;
    expect(item.name.value).toBe("laptop");
    expect(item.amountSen.value).toBeNull();
    expect(item.earliestMonth.value).toBeNull();
    expect(item.latestMonth.value).toBeNull();
    expect(item.allowedMethods.value).toBeNull();
    expect(item.allowedTerms.value).toBeNull();
    expect(item.required.value).toBeNull();
    expect(res.notUnderstood).toContain("maybe later");
  });
});
