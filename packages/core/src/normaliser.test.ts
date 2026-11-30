import { describe, expect, it } from "vitest";
import {
  normaliseDateToMonth,
  normaliseInstalment,
  normaliseMoney,
} from "./normaliser";

describe("NORM money cases", () => {
  it("NORM-01: parses RM1,200.00 to 120000 sen", () => {
    expect(normaliseMoney("RM1,200.00")).toEqual({
      ok: true,
      value: 120000,
      assumptions: [],
    });
  });

  it("NORM-02: parses plain integer 1200 to 120000 sen", () => {
    expect(normaliseMoney("1200")).toEqual({
      ok: true,
      value: 120000,
      assumptions: [],
    });
  });

  it("NORM-03: parses RM 1200 to 120000 sen", () => {
    expect(normaliseMoney("RM 1200")).toEqual({
      ok: true,
      value: 120000,
      assumptions: [],
    });
  });

  it("NORM-06: parses RM99.5 to 9950 sen without float drift", () => {
    expect(normaliseMoney("RM99.5")).toEqual({
      ok: true,
      value: 9950,
      assumptions: [],
    });
    expect(normaliseMoney("RM19.99")).toEqual({
      ok: true,
      value: 1999,
      assumptions: [],
    });
  });

  it("NORM-07: rejects ambiguous 1.200,00 format", () => {
    expect(normaliseMoney("1.200,00").ok).toBe(false);
    expect(normaliseMoney("1.200").ok).toBe(false);
    expect(normaliseMoney("12,34").ok).toBe(false);
  });

  it("NORM-08: rejects negative or empty amounts", () => {
    expect(normaliseMoney("RM-50").ok).toBe(false);
    expect(normaliseMoney("-50").ok).toBe(false);
    expect(normaliseMoney("").ok).toBe(false);
    expect(normaliseMoney("   ").ok).toBe(false);
  });
});

describe("NORM instalment cases", () => {
  it("NORM-04: parses 12 x RM100", () => {
    expect(normaliseInstalment("12 x RM100")).toEqual({
      ok: true,
      value: { instalments: 12, monthlyAmountSen: 10000 },
      assumptions: [],
    });
  });

  it("NORM-05: parses RM100/bulan", () => {
    expect(normaliseInstalment("RM100/bulan")).toEqual({
      ok: true,
      value: { monthlyAmountSen: 10000 },
      assumptions: [],
    });
  });
});

describe("NORM date cases", () => {
  it("NORM-09: parses Malay and English named dates without flags", () => {
    expect(normaliseDateToMonth("15 Dis 2026")).toEqual({
      ok: true,
      value: "2026-12",
      assumptions: [],
    });
    expect(normaliseDateToMonth("Dec 15 2026")).toEqual({
      ok: true,
      value: "2026-12",
      assumptions: [],
    });
    expect(normaliseDateToMonth("1 Mac 2026")).toEqual({
      ok: true,
      value: "2026-03",
      assumptions: [],
    });
    expect(normaliseDateToMonth("10 Mei 2026")).toEqual({
      ok: true,
      value: "2026-05",
      assumptions: [],
    });
    expect(normaliseDateToMonth("20 Ogos 2026")).toEqual({
      ok: true,
      value: "2026-08",
      assumptions: [],
    });
    expect(normaliseDateToMonth("5 Okt 2026")).toEqual({
      ok: true,
      value: "2026-10",
      assumptions: [],
    });
  });

  it("NORM-09a: parses 15/12/2026 (first > 12) with no flag", () => {
    expect(normaliseDateToMonth("15/12/2026")).toEqual({
      ok: true,
      value: "2026-12",
      assumptions: [],
    });
  });

  it("NORM-09b: parses 05/05/2026 (both equal) with no flag", () => {
    expect(normaliseDateToMonth("05/05/2026")).toEqual({
      ok: true,
      value: "2026-05",
      assumptions: [],
    });
  });

  it("NORM-09c: parses 03/04/2026 as DD/MM and flags slash-date-assumed-dd-mm", () => {
    expect(normaliseDateToMonth("03/04/2026")).toEqual({
      ok: true,
      value: "2026-04",
      assumptions: ["slash-date-assumed-dd-mm"],
    });
  });

  it("NORM-09d: parses 12/15/2026 as MM/DD and flags slash-date-mm-dd", () => {
    expect(normaliseDateToMonth("12/15/2026")).toEqual({
      ok: true,
      value: "2026-12",
      assumptions: ["slash-date-mm-dd"],
    });
  });

  it("NORM-09e: parses ISO 2026-12-15 with no flag", () => {
    expect(normaliseDateToMonth("2026-12-15")).toEqual({
      ok: true,
      value: "2026-12",
      assumptions: [],
    });
  });

  it("NORM-09f: rejects impossible date 31/04/2026", () => {
    expect(normaliseDateToMonth("31/04/2026").ok).toBe(false);
    expect(normaliseDateToMonth("15/15/2026").ok).toBe(false);
    expect(normaliseDateToMonth("29/02/2025").ok).toBe(false);
  });
});
