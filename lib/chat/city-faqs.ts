export interface LocationScopedFaq {
  category_id: number;
  language_code: string;
  location_slugs: string[];
  question: string;
}

export function selectLocationFaqs<T extends LocationScopedFaq>(
  faqs: T[],
  locationSlug: string,
): T[] {
  if (locationSlug === "global") {
    return faqs.filter((faq) => faq.location_slugs.includes("global"));
  }

  const cityQuestions = new Set(
    faqs
      .filter((faq) => faq.location_slugs.includes(locationSlug))
      .map(faqKey),
  );

  return faqs.filter((faq) => (
    faq.location_slugs.includes(locationSlug) ||
    (faq.location_slugs.includes("global") && !cityQuestions.has(faqKey(faq)))
  ));
}

function faqKey(faq: LocationScopedFaq) {
  return `${faq.category_id}:${faq.language_code}:${faq.question.trim().toLocaleLowerCase()}`;
}
