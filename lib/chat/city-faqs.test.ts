import { describe, expect, it } from "vitest";
import { selectLocationFaqs } from "./city-faqs";

const faq = (id: number, location_slug: string, question: string, category_id = 1) => ({
  id,
  category_id,
  language_code: "en",
  location_slug,
  question,
});

describe("city-aware FAQ selection", () => {
  it("uses a city FAQ instead of its matching global answer and keeps global fallbacks", () => {
    const selected = selectLocationFaqs([
      faq(1, "global", "What are your hours?"),
      faq(2, "jaipur", " What are your hours? "),
      faq(3, "global", "How do I book?"),
    ], "jaipur");

    expect(selected.map((item) => item.id)).toEqual([2, 3]);
  });

  it("keeps global FAQs for the global location only", () => {
    const selected = selectLocationFaqs([
      faq(1, "global", "What are your hours?"),
      faq(2, "jaipur", "What are your hours?"),
    ], "global");

    expect(selected.map((item) => item.id)).toEqual([1]);
  });

  it("does not override a FAQ from a different category", () => {
    const selected = selectLocationFaqs([
      faq(1, "global", "What are your hours?"),
      faq(2, "jaipur", "What are your hours?", 2),
    ], "jaipur");

    expect(selected.map((item) => item.id)).toEqual([1, 2]);
  });
});
