import type { DbRow } from "@/lib/db";
import { db } from "@/lib/db";
import { listPublishedFaqs } from "@/lib/repositories/chatbotFaqs";

export interface FaqKeyword extends DbRow {
  faq_id: number;
  keyword: string;
  normalized_keyword: string;
}

export async function listPublishedFaqKeywords(languageCode: string, locationSlug = "global") {
  const faqs = await listPublishedFaqs(languageCode, locationSlug);
  if (faqs.length === 0) return [];
  const faqIds = faqs.map((faq) => Number(faq.id));
  const [rows] = await db.execute<FaqKeyword[]>(
    `SELECT k.faq_id, k.keyword, k.normalized_keyword
     FROM faq_keywords k
     INNER JOIN chatbot_faqs f ON f.id = k.faq_id
     WHERE f.language_code = ? AND f.status = 'published' AND f.answer IS NOT NULL
       AND k.faq_id IN (?)`,
    [languageCode, faqIds],
  );
  return rows;
}

export async function createFaqKeyword(faqId: number, keyword: string, normalizedKeyword: string) {
  await db.execute(
    "INSERT INTO faq_keywords (faq_id, keyword, normalized_keyword) VALUES (?, ?, ?)",
    [faqId, keyword, normalizedKeyword],
  );
}
