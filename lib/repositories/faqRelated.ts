import { type Faq, type FaqQueryRow, faqColumns, mapFaqRows } from "@/lib/repositories/chatbotFaqs";
import { db } from "@/lib/db";
import { listPublishedFaqs } from "@/lib/repositories/chatbotFaqs";

export async function listRelatedPublishedFaqs(
  faqId: number,
  languageCode: string,
  locationSlug = "global",
) {
  const [rows] = await db.execute<FaqQueryRow[]>(
    `SELECT ${faqColumns}
     FROM faq_related r
     INNER JOIN chatbot_faqs f ON f.id = r.related_faq_id
     WHERE r.faq_id = ? AND f.language_code = ? AND f.status = 'published' AND f.answer IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM chatbot_faq_locations matched
         WHERE matched.faq_id = f.id AND matched.location_slug IN (?, 'global')
       )
     ORDER BY r.sort_order LIMIT 20`,
    [faqId, languageCode, locationSlug],
  );
  const visibleFaqs = await listPublishedFaqs(languageCode, locationSlug);
  const visibleByQuestion = new Map(
    visibleFaqs.map((faq) => [questionKey(faq), faq]),
  );
  const result = new Map<number, Faq>();
  for (const faq of mapFaqRows(rows)) {
    const visibleFaq = visibleByQuestion.get(questionKey(faq));
    if (visibleFaq) result.set(Number(visibleFaq.id), visibleFaq);
  }
  return [...result.values()].slice(0, 5);
}

export async function createFaqRelation(faqId: number, relatedFaqId: number, sortOrder: number) {
  await db.execute(
    "INSERT INTO faq_related (faq_id, related_faq_id, sort_order) VALUES (?, ?, ?)",
    [faqId, relatedFaqId, sortOrder],
  );
}

function questionKey(faq: Pick<Faq, "category_id" | "language_code" | "question">) {
  return `${faq.category_id}:${faq.language_code}:${faq.question.trim().toLocaleLowerCase()}`;
}
