SET @faq_location_column_count = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'chatbot_faqs'
    AND column_name = 'location_slug'
);

SET @faq_location_column_sql = IF(
  @faq_location_column_count = 0,
  'ALTER TABLE chatbot_faqs ADD COLUMN location_slug VARCHAR(80) NOT NULL DEFAULT ''global'' AFTER category_id',
  'SELECT 1'
);

PREPARE add_faq_location_column FROM @faq_location_column_sql;
EXECUTE add_faq_location_column;
DEALLOCATE PREPARE add_faq_location_column;

CREATE TABLE IF NOT EXISTS chatbot_faq_locations (
  faq_id BIGINT UNSIGNED NOT NULL,
  location_slug VARCHAR(80) NOT NULL,
  PRIMARY KEY (faq_id, location_slug),
  KEY idx_chatbot_faq_locations_city (location_slug, faq_id),
  CONSTRAINT fk_chatbot_faq_locations_faq
    FOREIGN KEY (faq_id) REFERENCES chatbot_faqs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO chatbot_faq_locations (faq_id, location_slug)
SELECT id, location_slug
FROM chatbot_faqs;
