import type { ResultSetHeader } from "mysql2/promise";
import { db, withTransaction, type DbRow } from "@/lib/db";
import { selectLocationFaqs } from "@/lib/chat/city-faqs";

export interface Faq extends DbRow {
  id: number;
  category_id: number;
  language_code: string;
  location_slugs: string[];
  question: string;
  answer: string | null;
  status: "draft" | "published" | "archived";
  needs_approval: number;
}

export interface FaqQueryRow extends DbRow {
  id: number;
  category_id: number;
  language_code: string;
  location_slugs: string | null;
  question: string;
  answer: string | null;
  status: "draft" | "published" | "archived";
  needs_approval: number;
}

export const faqColumns = `f.id, f.category_id, f.language_code,
  (SELECT GROUP_CONCAT(fl.location_slug ORDER BY fl.location_slug SEPARATOR ',')
   FROM chatbot_faq_locations fl WHERE fl.faq_id = f.id) AS location_slugs,
  f.question, f.answer, f.status, f.needs_approval`;

export function mapFaqRows(rows: FaqQueryRow[]): Faq[] {
  return rows.map(({ location_slugs, ...faq }) => ({
    ...faq,
    location_slugs: location_slugs?.split(",") ?? [],
  }));
}

export async function listPublishedFaqs(languageCode: string, locationSlug = "global") {
  const [rows] = await db.execute<FaqQueryRow[]>(
    `SELECT ${faqColumns}
     FROM chatbot_faqs f
     WHERE f.language_code = ? AND f.status = 'published' AND f.answer IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM chatbot_faq_locations matched
         WHERE matched.faq_id = f.id AND matched.location_slug IN (?, 'global')
       )
     ORDER BY CASE WHEN EXISTS (
       SELECT 1 FROM chatbot_faq_locations preferred
       WHERE preferred.faq_id = f.id AND preferred.location_slug = ?
     ) THEN 0 ELSE 1 END, f.id`,
    [languageCode, locationSlug, locationSlug],
  );
  return selectLocationFaqs(mapFaqRows(rows), locationSlug);
}

export async function listPublishedFaqsByCategory(
  categoryId: number,
  languageCode: string,
  locationSlug = "global",
) {
  const [rows] = await db.execute<FaqQueryRow[]>(
    `SELECT ${faqColumns}
     FROM chatbot_faqs f
     WHERE f.category_id = ? AND f.language_code = ? AND f.status = 'published' AND f.answer IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM chatbot_faq_locations matched
         WHERE matched.faq_id = f.id AND matched.location_slug IN (?, 'global')
       )
     ORDER BY CASE WHEN EXISTS (
       SELECT 1 FROM chatbot_faq_locations preferred
       WHERE preferred.faq_id = f.id AND preferred.location_slug = ?
     ) THEN 0 ELSE 1 END, f.id`,
    [categoryId, languageCode, locationSlug, locationSlug],
  );
  return selectLocationFaqs(mapFaqRows(rows), locationSlug);
}

export async function findPublishedFaqById(faqId: number, locationSlug = "global") {
  const [rows] = await db.execute<FaqQueryRow[]>(
    `SELECT ${faqColumns}
     FROM chatbot_faqs f
     WHERE f.id = ? AND f.status = 'published' AND f.answer IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM chatbot_faq_locations matched
         WHERE matched.faq_id = f.id AND matched.location_slug IN (?, 'global')
       )
     LIMIT 1`,
    [faqId, locationSlug],
  );
  const faq = mapFaqRows(rows)[0];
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
  const [rows] = await db.execute<FaqQueryRow[]>(
    `SELECT DISTINCT ${faqColumns}
     FROM chatbot_faqs f
     LEFT JOIN faq_keywords k ON k.faq_id = f.id
     WHERE f.language_code = ? AND f.status = 'published' AND f.answer IS NOT NULL
       AND (
         EXISTS (
           SELECT 1 FROM chatbot_faq_locations city_location
           WHERE city_location.faq_id = f.id AND city_location.location_slug = ?
         )
         OR (
           ? <> 'global'
           AND EXISTS (
             SELECT 1 FROM chatbot_faq_locations global_location
             WHERE global_location.faq_id = f.id AND global_location.location_slug = 'global'
           )
           AND NOT EXISTS (
             SELECT 1
             FROM chatbot_faqs city_faq
             INNER JOIN chatbot_faq_locations city_faq_location ON city_faq_location.faq_id = city_faq.id
             WHERE city_faq.category_id = f.category_id
               AND city_faq.language_code = f.language_code
               AND city_faq_location.location_slug = ?
               AND city_faq.status = 'published'
               AND city_faq.answer IS NOT NULL
               AND LOWER(TRIM(city_faq.question)) = LOWER(TRIM(f.question))
           )
         )
       )
       AND (f.question LIKE ? OR k.normalized_keyword LIKE ?)
     ORDER BY f.id LIMIT 100`,
    [languageCode, locationSlug, locationSlug, locationSlug, pattern, pattern],
  );
  return selectLocationFaqs(mapFaqRows(rows), locationSlug).slice(0, 30);
}

export async function listPublishedFaqsForCategoryMenu(
  categoryId: number,
  languageCode: string,
  locationSlug = "global",
) {
  const [rows] = await db.execute<FaqQueryRow[]>(
    `SELECT ${faqColumns}
     FROM chatbot_faqs f
     WHERE f.category_id = ? AND f.language_code = ? AND f.status = 'published' AND f.answer IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM chatbot_faq_locations matched
         WHERE matched.faq_id = f.id AND matched.location_slug IN (?, 'global')
       )
     ORDER BY CASE WHEN EXISTS (
       SELECT 1 FROM chatbot_faq_locations preferred
       WHERE preferred.faq_id = f.id AND preferred.location_slug = ?
     ) THEN 0 ELSE 1 END, f.id LIMIT 40`,
    [categoryId, languageCode, locationSlug, locationSlug],
  );
  return selectLocationFaqs(mapFaqRows(rows), locationSlug).slice(0, 8);
}

export async function createFaq(input: {
  categoryId: number;
  locationSlug?: string;
  locationSlugs?: string[];
  languageCode: string;
  question: string;
  answer: string | null;
  status: "draft" | "published" | "archived";
  needsApproval: boolean;
}) {
  const locationSlugs = Array.from(new Set(input.locationSlugs ?? [input.locationSlug ?? "global"]));
  if (!locationSlugs.length) {
    throw new Error("Choose at least one FAQ location.");
  }

  return withTransaction(async (connection) => {
    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO chatbot_faqs
        (category_id, location_slug, language_code, question, answer, status, needs_approval, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, IF(? = 'published', CURRENT_TIMESTAMP, NULL))`,
      [
        input.categoryId,
        locationSlugs[0],
        input.languageCode,
        input.question,
        input.answer,
        input.status,
        input.needsApproval,
        input.status,
      ],
    );
    await connection.query(
      "INSERT INTO chatbot_faq_locations (faq_id, location_slug) VALUES ?",
      [locationSlugs.map((locationSlug) => [result.insertId, locationSlug])],
    );
    return result.insertId;
  });
}
