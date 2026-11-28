-- Beispieldaten für die lokale Entwicklung.
-- Anwenden mit: npm run db:seed:local

INSERT OR IGNORE INTO users (id, email, name, role, active, created_at) VALUES
  ('u-admin', 'admin@example.com', 'Admin', 'admin', 1, unixepoch() * 1000),
  ('u-member', 'mitarbeiter@example.com', 'Mitarbeiter', 'member', 1, unixepoch() * 1000),
  ('u-member2', 'jonas@example.com', 'Jonas Beispiel', 'member', 1, unixepoch() * 1000);

INSERT OR IGNORE INTO clients (id, name, color, created_by, created_at) VALUES
  ('c-intern', 'HelloNew', 'blue', 'u-admin', unixepoch() * 1000),
  ('c-demo', 'Beispielkunde GmbH', 'green', 'u-admin', unixepoch() * 1000);

INSERT OR IGNORE INTO projects (id, client_id, name, color, external_id, hourly_rate_cents, budget_type, budget_value, created_by, created_at) VALUES
  ('p-intern', 'c-intern', 'Intern', 'blue', NULL, NULL, 'none', NULL, 'u-admin', unixepoch() * 1000),
  ('p-poster', 'c-demo', 'AI Art Poster', 'green', 'AG-10_26-2557', 12000, 'money', 570000, 'u-admin', unixepoch() * 1000);

INSERT OR IGNORE INTO project_members (project_id, user_id, hourly_rate_cents) VALUES
  ('p-intern', 'u-admin', NULL),
  ('p-intern', 'u-member', NULL),
  ('p-intern', 'u-member2', NULL),
  ('p-poster', 'u-admin', NULL),
  ('p-poster', 'u-member', 9500);

INSERT OR IGNORE INTO tag_categories (id, name, created_at) VALUES
  ('tc-kreation', 'Kreation', unixepoch() * 1000),
  ('tc-kommunikation', 'Kommunikation', unixepoch() * 1000);

INSERT OR IGNORE INTO tags (id, name, category_id) VALUES
  ('t-konzept', 'Konzept', 'tc-kreation'),
  ('t-design', 'Design', 'tc-kreation'),
  ('t-meeting', 'Meeting', 'tc-kommunikation'),
  ('t-abstimmung', 'Abstimmung', 'tc-kommunikation');

INSERT OR IGNORE INTO project_tag_categories (project_id, category_id) VALUES
  ('p-intern', 'tc-kommunikation'),
  ('p-poster', 'tc-kreation'),
  ('p-poster', 'tc-kommunikation');

INSERT OR IGNORE INTO settings (id, agency_name) VALUES (1, 'HelloNew');

-- Beispiel-Einträge in der aktuellen Woche (Montag = date('now', 'weekday 1', '-7 days')).
INSERT OR IGNORE INTO time_entries (id, user_id, project_id, date, duration_minutes, start_time, end_time, note, created_by, created_at) VALUES
  ('e-1', 'u-admin', 'p-intern', date('now', 'weekday 1', '-7 days'), 240, NULL, NULL, 'Teammeeting und Planung', 'u-admin', unixepoch() * 1000),
  ('e-2', 'u-admin', 'p-poster', date('now', 'weekday 1', '-7 days'), 150, '13:00', '15:30', 'Erste Entwürfe Poster', 'u-admin', unixepoch() * 1000 + 1),
  ('e-3', 'u-admin', 'p-intern', date('now', 'weekday 1', '-6 days'), 210, NULL, NULL, NULL, 'u-admin', unixepoch() * 1000 + 2),
  ('e-4', 'u-admin', 'p-poster', date('now', 'weekday 1', '-6 days'), 240, NULL, NULL, 'Feedbackrunde mit Kunde', 'u-admin', unixepoch() * 1000 + 3),
  ('e-5', 'u-admin', 'p-poster', date('now', 'weekday 1', '-5 days'), 95, NULL, NULL, 'Reinzeichnung', 'u-admin', unixepoch() * 1000 + 4),
  ('e-6', 'u-member', 'p-poster', date('now', 'weekday 1', '-7 days'), 300, NULL, NULL, 'Illustration', 'u-member', unixepoch() * 1000 + 5);

INSERT OR IGNORE INTO time_entry_tags (time_entry_id, tag_id) VALUES
  ('e-2', 't-design'),
  ('e-4', 't-konzept');

-- Teams
INSERT OR IGNORE INTO teams (id, name, created_at) VALUES
  ('team-design', 'Design', unixepoch() * 1000),
  ('team-management', 'Management', unixepoch() * 1000);

INSERT OR IGNORE INTO team_members (team_id, user_id) VALUES
  ('team-design', 'u-member'),
  ('team-design', 'u-member2'),
  ('team-management', 'u-admin');
