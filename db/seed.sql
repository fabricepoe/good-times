-- Beispieldaten für die lokale Entwicklung.
-- Anwenden mit: npm run db:seed:local

INSERT OR IGNORE INTO users (id, email, name, role, active, created_at) VALUES
  ('u-admin', 'admin@example.com', 'Admin', 'admin', 1, unixepoch() * 1000),
  ('u-member', 'mitarbeiter@example.com', 'Mitarbeiter', 'member', 1, unixepoch() * 1000);

INSERT OR IGNORE INTO clients (id, name, color, created_by, created_at) VALUES
  ('c-intern', 'HelloNew', 'blue', 'u-admin', unixepoch() * 1000),
  ('c-demo', 'Beispielkunde GmbH', 'green', 'u-admin', unixepoch() * 1000);

INSERT OR IGNORE INTO projects (id, client_id, name, color, external_id, hourly_rate_cents, budget_type, budget_value, tag_mode, created_by, created_at) VALUES
  ('p-intern', 'c-intern', 'Intern', 'blue', NULL, NULL, 'none', NULL, 'all', 'u-admin', unixepoch() * 1000),
  ('p-poster', 'c-demo', 'AI Art Poster', 'green', 'AG-10_26-2557', 12000, 'money', 570000, 'selected', 'u-admin', unixepoch() * 1000);

INSERT OR IGNORE INTO project_members (project_id, user_id, hourly_rate_cents) VALUES
  ('p-intern', 'u-admin', NULL),
  ('p-intern', 'u-member', NULL),
  ('p-poster', 'u-admin', NULL),
  ('p-poster', 'u-member', 9500);

INSERT OR IGNORE INTO tags (id, name) VALUES
  ('t-konzept', 'Konzept'),
  ('t-design', 'Design'),
  ('t-meeting', 'Meeting'),
  ('t-abstimmung', 'Abstimmung');

INSERT OR IGNORE INTO project_tags (project_id, tag_id) VALUES
  ('p-poster', 't-konzept'),
  ('p-poster', 't-design');

INSERT OR IGNORE INTO settings (id, agency_name) VALUES (1, 'HelloNew');
