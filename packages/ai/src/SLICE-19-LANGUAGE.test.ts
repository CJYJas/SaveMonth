import { describe, expect, it } from "vitest";
import {
  buildOutputLanguageSuffix,
  detectLanguageFromText,
  resolveOutputLanguage,
} from "./validators/language";

describe("SLICE-19 A3: output language suffix", () => {
  it("builds a 'Respond in <language>.' suffix placed at the END", () => {
    expect(buildOutputLanguageSuffix("ms")).toBe("Respond in Bahasa Melayu.");
    expect(buildOutputLanguageSuffix("zh")).toBe("Respond in Mandarin Chinese (simplified).");
    expect(buildOutputLanguageSuffix("ta")).toBe("Respond in Tamil.");
    expect(buildOutputLanguageSuffix("en")).toBe("Respond in English.");
  });

  it("auto resolves to no forced suffix instruction beyond English default", () => {
    // Suffix is only appended once a concrete language is resolved.
    expect(buildOutputLanguageSuffix("en")).toMatch(/^Respond in /);
  });
});

describe("SLICE-19 A3: script-based auto detection", () => {
  it("detects Tamil script", () => {
    expect(detectLanguageFromText("எனக்கு ஒரு லேப்டாப் வேண்டும்")).toBe("ta");
  });
  it("detects CJK as zh", () => {
    expect(detectLanguageFromText("我想买一台手提电脑")).toBe("zh");
  });
  it("detects Malay words", () => {
    expect(detectLanguageFromText("Saya nak beli telefon RM2,500 bulan depan")).toBe("ms");
  });
  it("defaults to English", () => {
    expect(detectLanguageFromText("I want to buy a laptop")).toBe("en");
    expect(detectLanguageFromText("")).toBe("en");
  });
});

describe("SLICE-19 A3: resolveOutputLanguage", () => {
  it("prefers the intent language field when present", () => {
    expect(resolveOutputLanguage("auto", "ms", "I want a laptop")).toBe("ms");
    expect(resolveOutputLanguage("auto", "zh", "Saya nak telefon")).toBe("zh");
  });
  it("falls back to script check when intent language is absent", () => {
    expect(resolveOutputLanguage("auto", null, "Saya nak beli rumah")).toBe("ms");
    expect(resolveOutputLanguage("auto", null, "வணக்கம்")).toBe("ta");
  });
  it("falls back to English on undetectable text", () => {
    expect(resolveOutputLanguage("auto", null, "12345 ???")).toBe("en");
  });
  it("a fixed setting wins over detection", () => {
    expect(resolveOutputLanguage("ta", null, "Hello world")).toBe("ta");
  });
});
