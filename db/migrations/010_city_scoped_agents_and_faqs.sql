ALTER TABLE chatbot_agents
  ADD COLUMN location_slug VARCHAR(80) NULL AFTER display_name,
  ADD KEY idx_chatbot_agent_location (location_slug, status);
