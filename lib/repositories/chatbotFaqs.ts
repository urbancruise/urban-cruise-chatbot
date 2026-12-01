import type { ResultSetHeader } from "mysql2/promise";
import { db, type DbRow } from "@/lib/db";
import { selectLocationFaqs } from "@/lib/chat/city-faqs";

export interface Faq extends DbRow {
  id: number;
  category_id: number;
  language_code: string;
  location_slug: string;
  question: string;
  answer: string | null;
  status: "draft" | "published" | "archived";
  needs_approval: number;
}

export async function listPublishedFaqs(languageCode: string, locationSlug = "global") {
  const [rows] = await db.execute<Faq[]>(
    `SELECT id, category_id, language_code, location_slug, question, answer, status, needs_approval
     FROM chatbot_faqs
     WHERE language_code = ? AND status = 'published' AND answer IS NOT NULL
       AND location_slug IN (?, 'global')
     ORDER BY CASE WHEN location_slug = ? THEN 0 ELSE 1 END, id`,
    [languageCode, locationSlug, locationSlug],
  );
  return selectLocationFaqs(rows, locationSlug);
}

export async function listPublishedFaqsByCategory(
  categoryId: number,
  languageCode: string,
  locationSlug = "global",
) {
  const [rows] = await db.execute<Faq[]>(
    `SELECT id, category_id, language_code, location_slug, question, answer, status, needs_approval
     FROM chatbot_faqs
     WHERE category_id = ? AND language_code = ? AND status = 'published' AND answer IS NOT NULL
       AND location_slug IN (?, 'global')
     ORDER BY CASE WHEN location_slug = ? THEN 0 ELSE 1 END, id`,
    [categoryId, languageCode, locationSlug, locationSlug],
  );
  return selectLocationFaqs(rows, locationSlug);
}

export async function findPublishedFaqById(faqId: number, locationSlug = "global") {
  const [rows] = await db.execute<Faq[]>(
    `SELECT id, category_id, language_code, location_slug, question, answer, status, needs_approval
     FROM chatbot_faqs
     WHERE id = ? AND status = 'published' AND answer IS NOT NULL
       AND location_slug IN (?, 'global')
     LIMIT 1`,
    [faqId, locationSlug],
  );
  const faq = rows[0];
  if (!faq) return null;
  const visibleFaqs = await listPublishedFaqsByCategory(
    faq.category_id,
    faq.language_code,
    locationSlug,
  );
  return visibleFaqs.find((item) => item.id === faqId) ?? null;
}

export async function searchPublishedFaqs(
  query: string,
  languageCode: string,
  locationSlug = "global",
) {
  const pattern = `%${query}%`;
  const [rows] = await db.execute<Faq[]>(
    `SELECT DISTINCT f.id, f.category_id, f.language_code, f.location_slug,
       f.question, f.answer, f.status, f.needs_approval
     FROM chatbot_faqs f
     LEFT JOIN faq_keywords k ON k.faq_id = f.id
     WHERE f.language_code = ? AND f.status = 'published' AND f.answer IS NOT NULL
       AND f.location_slug IN (?, 'global')
       AND (
         f.location_slug = ? OR
         (f.location_slug = 'global' AND ? <> 'global' AND NOT EXISTS (
           SELECT 1 FROM chatbot_faqs city_faq
           WHERE city_faq.category_id = f.category_id
             AND city_faq.language_code = f.language_code
             AND city_faq.location_slug = ?
             AND city_faq.status = 'published'
             AND city_faq.answer IS NOT NULL
             AND LOWER(TRIM(city_faq.question)) = LOWER(TRIM(f.question))
         ))
       )
       AND (f.question LIKE ? OR k.normalized_keyword LIKE ?)
     ORDER BY f.id LIMIT 100`,
    [languageCode, locationSlug, locationSlug, locationSlug, locationSlug, pattern, pattern],
  );
  return selectLocationFaqs(rows, locationSlug).slice(0, 30);
}

export async function listPublishedFaqsForCategoryMenu(
  categoryId: number,
  languageCode: string,
  locationSlug = "global",
) {
  const [rows] = await db.execute<Faq[]>(
    `SELECT id, category_id, language_code, location_slug, question, answer, status, needs_approval
     FROM chatbot_faqs
     WHERE category_id = ? AND language_code = ? AND status = 'published' AND answer IS NOT NULL
       AND location_slug IN (?, 'global')
     ORDER BY CASE WHEN location_slug = ? THEN 0 ELSE 1 END, id LIMIT 40`,
    [categoryId, languageCode, locationSlug, locationSlug],
  );
  return selectLocationFaqs(rows, locationSlug).slice(0, 8);
}

export async function createFaq(input: {
  categoryId: number;
  locationSlug?: string;
  languageCode: string;
  question: string;
  answer: string | null;
  status: "draft" | "published" | "archived";
  needsApproval: boolean;
}) {
  const [result] = await db.execute<ResultSetHeader>(
    `INSERT INTO chatbot_faqs
      (category_id, location_slug, language_code, question, answer, status, needs_approval, published_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, IF(? = 'published', CURRENT_TIMESTAMP, NULL))`,
    [
      input.categoryId,
      input.locationSlug ?? "global",
      input.languageCode,
      input.question,
      input.answer,
      input.status,
      input.needsApproval,
      input.status,
    ],
  );
  return result.insertId;
}
