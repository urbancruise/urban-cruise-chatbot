export interface LocationScopedFaq {
  category_id: number;
  language_code: string;
  location_slug: string;
  question: string;
}

export function selectLocationFaqs<T extends LocationScopedFaq>(
  faqs: T[],
  locationSlug: string,
): T[] {
  if (locationSlug === "global") {
    return faqs.filter((faq) => faq.location_slug === "global");
  }

  const cityQuestions = new Set(
    faqs
      .filter((faq) => faq.location_slug === locationSlug)
      .map(faqKey),
  );

  return faqs.filter((faq) => (
    faq.location_slug === locationSlug ||
    (faq.location_slug === "global" && !cityQuestions.has(faqKey(faq)))
  ));
}

function faqKey(faq: LocationScopedFaq) {
  return `${faq.category_id}:${faq.language_code}:${faq.question.trim().toLocaleLowerCase()}`;
}
