ALTER TABLE chatbot_sessions
  ADD COLUMN conversation_type ENUM('faq', 'agent_chat') NOT NULL DEFAULT 'faq' AFTER service_mode;

UPDATE chatbot_sessions
SET conversation_type = 'agent_chat'
WHERE agent_chat_status <> 'none'
   OR assigned_agent_id IS NOT NULL
   OR assigned_cms_user_id IS NOT NULL;
