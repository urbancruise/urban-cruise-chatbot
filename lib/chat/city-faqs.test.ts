import { describe, expect, it } from "vitest";
import { selectLocationFaqs } from "./city-faqs";

const faq = (id: number, location_slugs: string[], question: string, category_id = 1) => ({
  id,
  category_id,
  language_code: "en",
  location_slugs,
  question,
});

describe("city-aware FAQ selection", () => {
  it("uses a city FAQ instead of its matching global answer and keeps global fallbacks", () => {
    const selected = selectLocationFaqs([
      faq(1, ["global"], "What are your hours?"),
      faq(2, ["jaipur"], " What are your hours? "),
      faq(3, ["global"], "How do I book?"),
    ], "jaipur");

    expect(selected.map((item) => item.id)).toEqual([2, 3]);
  });

  it("keeps global FAQs for the global location only", () => {
    const selected = selectLocationFaqs([
      faq(1, ["global"], "What are your hours?"),
      faq(2, ["jaipur"], "What are your hours?"),
    ], "global");

    expect(selected.map((item) => item.id)).toEqual([1]);
  });

  it("shows a multi-city FAQ in every selected city", () => {
    const faqs = [
      faq(1, ["jaipur", "udaipur"], "Which routes do you serve?"),
      faq(2, ["global"], "How do I book?"),
    ];

    expect(selectLocationFaqs(faqs, "jaipur").map((item) => item.id)).toEqual([1, 2]);
    expect(selectLocationFaqs(faqs, "udaipur").map((item) => item.id)).toEqual([1, 2]);
    expect(selectLocationFaqs(faqs, "delhi").map((item) => item.id)).toEqual([2]);
  });

  it("uses a FAQ assigned to Global and selected cities in each applicable location", () => {
    const faqs = [faq(1, ["global", "jaipur", "udaipur"], "Where do you operate?")];

    expect(selectLocationFaqs(faqs, "global").map((item) => item.id)).toEqual([1]);
    expect(selectLocationFaqs(faqs, "jaipur").map((item) => item.id)).toEqual([1]);
    expect(selectLocationFaqs(faqs, "udaipur").map((item) => item.id)).toEqual([1]);
    expect(selectLocationFaqs(faqs, "delhi").map((item) => item.id)).toEqual([1]);
  });

  it("applies a single-city override without hiding a multi-city answer elsewhere", () => {
    const faqs = [
      faq(1, ["jaipur"], "What are your hours?"),
      faq(2, ["jaipur", "udaipur"], "How do I book?"),
      faq(3, ["global"], "What are your hours?"),
      faq(4, ["global"], "How do I book?"),
    ];

    expect(selectLocationFaqs(faqs, "jaipur").map((item) => item.id)).toEqual([1, 2]);
    expect(selectLocationFaqs(faqs, "udaipur").map((item) => item.id)).toEqual([2, 3]);
  });

  it("does not override a FAQ from a different category", () => {
    const selected = selectLocationFaqs([
      faq(1, ["global"], "What are your hours?"),
      faq(2, ["jaipur"], "What are your hours?", 2),
    ], "jaipur");

    expect(selected.map((item) => item.id)).toEqual([1, 2]);
  });
});
