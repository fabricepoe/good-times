# PRD – Good Times (Zeiterfassung für die Agentur)

| | |
|---|---|
| **Status** | v0.4 (Teams, Mitarbeiter-Seite) |
| **Stand** | 28.11.2026 |
| **Owner** | Fabrice Pöhlmann |
| **Ziel-Release** | MVP |

Punkte mit **⚠️ zu bestätigen** sind Annahmen, die noch abgestimmt werden müssen.

---

## 1. Ziel & Problem

Mitarbeiter der Agentur sollen ihre Arbeitszeit **täglich und minutengenau** auf **Projekte** buchen. Die Agentur muss diese Zeiten pro Projekt auswerten und ihren **Kunden als PDF oder CSV/Excel** zur Verfügung stellen können.

### Ziele des MVP
1. Mitarbeiter erfassen ihre Zeiten schnell in einer Kalenderansicht (Timer, manuelle Dauer oder Von–Bis).
2. Jeder Mitarbeiter kann Projekte und Kunden anlegen; neue Projekte sind sofort buchbar.
3. Budgets und Stundensätze pro Projekt machen den Verbrauch sichtbar.
4. Kunden-Exporte (PDF, CSV, Excel) mit frei wählbaren Spalten.

### Nicht-Ziele (MVP)
- Memories / automatische Aktivitätserfassung
- Status-Feld („State“) an Einträgen
- Dark Mode
- CSV-Import bestehender Projekte
- Mehrsprachigkeit (nur Deutsch)
- Freigabe-Workflow (Wochen einreichen/genehmigen)
- Rechnungsstellung, Urlaubs-/Abwesenheitsverwaltung, Soll/Ist-Arbeitszeit
- Native Mobile Apps

### Erfolgskriterien
- Ein Eintrag ist in **≤ 3 Klicks / ≤ 10 Sekunden** angelegt.
- Alle Mitarbeiter buchen ihre Zeiten ausschließlich im neuen Tool.
- Ein Kunden-Export für ein Projekt und einen Zeitraum dauert unter 1 Minute.

---

## 2. Nutzer & Rollen

| Rolle | Rechte |
|---|---|
| **Mitarbeiter** | Eigene Zeiteinträge anlegen, bearbeiten, löschen (außer in gesperrten Zeiträumen). Projekte und Kunden anlegen. Eigene Projekte (als Ersteller) bearbeiten und archivieren. Stundensätze, Beträge und Budgets der Projekte sehen, denen er zugewiesen ist. Exporte für diese Projekte erstellen. |
| **Admin** | Alles wie Mitarbeiter, plus: Zeiten aller Mitarbeiter sehen und bearbeiten, alle Projekte und Kunden bearbeiten und archivieren, Nutzer verwalten (einladen, deaktivieren, Rolle setzen), Zeiträume sperren, Tags verwalten. |

---

## 3. Funktionale Anforderungen

### 3.1 Zeiterfassung – Kalenderansicht (Hauptscreen)

**Navigation & Kopfleiste**
- Umschalter **Tag / Woche / Monat** (Standard: Woche, Montag bis Sonntag).
- Vor/Zurück-Pfeile, Anzeige des Zeitraums (z. B. „30. Nov → 6. Dez“), Button **„Heute“**.
- Summe der erfassten Zeit im angezeigten Zeitraum.
- Filter nach Projekt/Kunde.
- **Personenauswahl** („Ich“): Admins können die Kalender anderer Mitarbeiter ansehen und bearbeiten. Mitarbeiter sehen nur sich selbst.

**Tagesspalten**
- Kopf je Tag: Wochentag, Datum und **Tagessumme** (z. B. „7h 30m“).
- Einträge erscheinen als **Blöcke, die sich untereinander stapeln**. Sie stehen nicht auf einer Uhrzeit-Achse.
- Die **Blockhöhe ist proportional zur Dauer** (Mindesthöhe für kurze Einträge, damit sie lesbar bleiben).
- Ein Block zeigt: **Projektname**, **Kunde**, **Dauer**, Indikatoren für **Tags** und **Von–Bis-Zeit** bzw. einen laufenden Timer.
- Die Blockfarbe entspricht der Projektfarbe.
- Beim Hover über freie Fläche unterhalb der Blöcke erscheint **„Neuer Eintrag“**. Ein Klick öffnet das Erfassungspanel für diesen Tag.
- Ein Klick auf einen Block öffnet das Panel zum Bearbeiten.
- Die **Dauer lässt sich per Ziehen** am unteren Griff des Blocks ändern (in 5-Minuten-Schritten, beim Loslassen gespeichert).
- Gesperrte Tage werden sichtbar markiert und sind nicht bearbeitbar.

**Monatsansicht:** Kalenderraster Mo–So über den ganzen Monat. Jede Tageszelle zeigt Tagessumme und bis zu drei Projekte (Farbpunkt, Name, Dauer), weitere als „+n weitere“. Tage außerhalb des Monats sind ausgegraut. Ein Klick wechselt in die Tagesansicht. Die Summe in der Kopfleiste zählt nur Tage des Monats.

### 3.2 Erfassungspanel (Zeiteintrag anlegen/bearbeiten)

Das Panel öffnet sich als Seitenpanel von rechts.

| Feld | Pflicht | Details |
|---|---|---|
| **Notiz** | optional, außer das Projekt verlangt eine Notiz | Freitext, mehrzeilig. |
| **Projekt** | ja | Durchsuchbares Dropdown mit Farbe, Projektname und Kunde in Klammern. Es zeigt **nur aktive Projekte, denen der Nutzer zugewiesen ist**. Zuletzt genutzte Projekte stehen oben. |
| **Erfasste Zeit** | ja (> 0) | Stunden und Minuten einzeln editierbar, **minutengenau**. |
| **Schnellwahl** | – | Buttons **+15m / +30m / +1h** addieren auf die aktuelle Zeit (2 × +30m = 1h). |
| **Timer** | – | Startet und stoppt die Zeitmessung (siehe 3.3). |
| **Von & Bis** | optional | Start- und Endzeit. Die Dauer wird daraus berechnet. Ändert man danach die Dauer manuell, verschiebt sich die Endzeit. |
| **Tags** | optional | Mehrfachauswahl, gruppiert nach Tag-Kategorie. Angeboten werden die aktiven Tags aller Kategorien, die dem Projekt zugewiesen sind. Ohne zugewiesene Kategorie wird der Bereich ausgeblendet. |
| **Datum** | ja | Vorbelegt mit dem angeklickten Tag, im Panel änderbar. |
| **Mehr (…)** | – | Duplizieren, Löschen. |

- **Speichern** / **Abbrechen**. Mit `Enter` + `Cmd/Ctrl` speichern, mit `Esc` abbrechen.
- **Validierung:**
  - Ein Projekt ist ausgewählt.
  - Die Dauer ist größer als 0 und höchstens 24 h.
  - Wenn das Projekt es verlangt, ist eine Notiz eingetragen.
  - Der Tag ist nicht gesperrt.
- **Schnelles Ausfüllen:** Das Projekt-Dropdown zeigt die zuletzt genutzten Projekte oben. Ein weiteres Autofill gibt es im MVP nicht.

### 3.3 Timer
- Pro Nutzer läuft **maximal ein Timer gleichzeitig**. Startet man einen neuen, wird der laufende gestoppt und gespeichert. **⚠️ zu bestätigen**
- Der Startzeitpunkt wird serverseitig gespeichert. Der Timer läuft daher weiter, wenn man das Panel schließt, die Seite neu lädt oder das Gerät wechselt.
- Ein laufender Timer ist global sichtbar (Kopfleiste und Block mit laufender Zeit) und von überall stoppbar.
- Beim Stoppen wird die gemessene Zeit auf die bereits erfasste Dauer addiert und auf ganze Minuten gerundet.

### 3.4 Projekte

**Projektliste**
- Suche und Schnellsprung („Zu Projekt springen…“).
- Filter:
  - Status (aktiv/archiviert)
  - „Mir zugewiesen“
  - Tag
  - Budget (mit/ohne, überschritten)
  - Kunde
  - „Filter zurücksetzen“
- Spalten: Projekt (mit Farbpunkt), Kunde, erfasste Stunden, Budget, Budgetverbrauch (Balken und %), Restbudget. Alle Spalten sind sortierbar.
- Aktionen: **Kunden verwalten**, **Neues Projekt**.

**Projekt anlegen/bearbeiten**

*Projektdetails*
- **Projektname** (Pflicht)
- **Farbe**: Auswahl aus einer kuratierten Palette (Geist-Farbskalen), optional „Kundenfarbe übernehmen“.
- **Kunde** (Pflicht), mit „Neuen Kunden anlegen“ direkt im Formular.
- **Beschreibung** (optional).
- **Angebot Nr.** (optional), z. B. `AG-10_26-2557`.
- **Notiz beim Buchen erforderlich** (Checkbox).

*Personen & Stundensätze*
- **Personen** und **Stundensätze** werden unabhängig voneinander eingestellt.
- **Personen:** Mehrfachauswahl als Dropdown mit Suche und „Alle / Keine“ („3 Personen ▾“). Der Ersteller ist automatisch zugewiesen.
- **Teams:** Mehrfachauswahl als Dropdown mit Suche und „Alle / Keine“ („1 Team ▾“). Alle aktiven Mitglieder eines gewählten Teams sind automatisch im Projekt – auch wer später ins Team kommt. Wer das Team verlässt (oder deaktiviert wird), wird wieder entfernt, sofern er nicht zusätzlich einzeln zugewiesen ist.
- In der Personen-Liste des Projekts sind über ein Team zugewiesene Personen markiert („über Design“) und lassen sich nur über das Team entfernen.
- **Nur zugewiesene Personen können auf das Projekt buchen.**
- **Standard-Stundensatz** (Auswahl):
  - **Kein Stundensatz:** keine Beträge.
  - **Gleich für alle:** ein Satz (€/h) für alle zugewiesenen Personen; die Tabelle zeigt ihn je Person nur an.
  - **Individuelle Sätze:** je Person ein eigener Satz in der Tabelle; leer = für diese Person kein Betrag.
- Wechselt man den Modus, bleiben die eingegebenen Werte im Formular erhalten, gespeichert wird nur der gewählte Modus.
- **Satzänderungen wirken auf alle Einträge des Projekts**, auch rückwirkend. Beträge werden nicht am Eintrag gespeichert, sondern immer aus Dauer × aktuellem wirksamem Satz berechnet.
- Hinweis im UI beim Ändern eines Satzes: „Der neue Satz gilt für alle bisherigen und künftigen Einträge. Bereits versendete Exporte können abweichen.“

*Budget* (optional, „Budget aktivieren“)
- Typ **Zeit** (Stunden) oder **Geld** (EUR, berechnet aus Dauer × wirksamem Satz).
- Gesamtbudget über die Projektlaufzeit, ohne Wiederholung.
- Verbrauchsanzeige in Projektliste und Projektdetail:
  - neutral bis 80 %
  - Warnfarbe (Amber) ab 80 %
  - Rot ab 100 %
- Buchungen über das Budget hinaus bleiben erlaubt.

*Tags*
- Auswahl einer oder mehrerer **Tag-Kategorien** (siehe 3.6). Deren Tags stehen beim Buchen auf das Projekt zur Auswahl.
- Keine Kategorie gewählt = keine Tags für dieses Projekt.

**Archivieren statt Löschen:** Archivierte Projekte sind nicht mehr buchbar, bleiben aber in Exporten und Auswertungen erhalten. Bearbeiten und archivieren dürfen der Ersteller und Admins. Endgültig löschen können nur Admins, und nur Projekte ohne Einträge.

**Projektdetailseite:** Stammdaten, Budgetverbrauch, Summe nach Person, Liste aller Einträge mit Zeitraumfilter und der Button **„Exportieren“**.

### 3.5 Kunden
- Liste mit Name, Farbe, Anzahl aktiver Projekte und Summe der erfassten Stunden.
- Anlegen/Bearbeiten: **Name** (Pflicht) und **Farbe**. Jeder Mitarbeiter darf Kunden anlegen.
- Archivieren wie bei Projekten.

### 3.6 Tags und Tag-Kategorien
- Tags gelten für den ganzen Workspace und sind in **Kategorien** eingeteilt (z. B. „Leistungsart“: Konzept, Design, Reinzeichnung; „Kommunikation“: Meeting, Abstimmung).
- Jeder Tag gehört zu genau einer Kategorie. Tag-Namen sind workspace-weit eindeutig.
- **Seite „Tags“:** Admins legen Kategorien und Tags an, benennen sie um und archivieren sie. Mitarbeiter sehen die Seite nur lesend.
- Archivierte Tags und Kategorien sind nicht mehr auswählbar, bleiben aber an bestehenden Einträgen und in Exporten erhalten.
- Im Projekt werden Kategorien zugewiesen (3.4). Beim Erfassen stehen die Tags dieser Kategorien zur Auswahl, gruppiert nach Kategorie.
- Mehrere Tags pro Eintrag sind möglich. Der Server prüft, dass nur Tags aus den Kategorien des Projekts gesetzt werden.

### 3.7 Kunden-Export (PDF / CSV / Excel)
- Start aus der Projektdetailseite. Ein Export umfasst genau ein Projekt und einen Zeitraum.
- Exportieren dürfen alle dem Projekt zugewiesenen Mitarbeiter und Admins.
- **Auswahl vor jedem Export:**
  - Zeitraum (Monat, frei wählbar)
  - Format: PDF, CSV oder XLSX
  - **Spalten an/aus** (Häkchen):

    | Spalte | Standard |
    |---|---|
    | Datum | an |
    | Dauer | an |
    | Notiz | an |
    | Mitarbeiter | an |
    | Stundensatz | aus |
    | Betrag | aus |
    | Tags | aus |

  - Die letzte Auswahl wird pro Projekt gemerkt.
- **Inhalt:** **alle Einträge des Projekts** im Zeitraum, von allen Mitarbeitern, chronologisch sortiert.
- Fußzeile mit Summe der Stunden, bei aktivem Betrag auch mit Summe in EUR.
- **PDF:** Kopf mit **Agentur-Logo** (Upload durch Admin in den Einstellungen), **Kunde**, **Projekt**, **externer ID** (falls gesetzt), **Zeitraum** und **Erstelldatum** (z. B. „01.11.2026 – 30.11.2026 · erstellt am 01.12.2026“). Darunter eine sauber formatierte Tabelle (Geist-Typografie, deutsches Datums- und Zahlenformat).
- **CSV:** UTF-8 mit BOM, Semikolon als Trennzeichen, Dauer als Dezimalstunden **und** als `h:mm`.
- **XLSX:** gleiche Spalten wie CSV, Zahlen als echte Zahlenwerte.

### 3.8 Zeitraum-Sperre (Admin)
- Admins setzen eine **globale Sperre** mit Stichtag (z. B. „bis einschließlich 31.10.2026“). Sie gilt für alle Projekte und alle Mitarbeiter.
- In gesperrten Zeiträumen können Einträge nicht angelegt, geändert oder gelöscht werden. Admins können die Sperre aufheben.

### 3.9 Team: Mitarbeiter & Teams (Admin)
- Eigene Seite **„Team“** (Adresse `/team`, alte Adresse `/mitarbeiter` leitet weiter) in der Seitennavigation (Personen-Icon; Kunden haben ein Gebäude-Icon). Die Seite hat zwei Tabs: „Mitarbeiter“ und „Teams“.
- **Mitarbeiter:** anlegen und bearbeiten (Name, E-Mail, Rolle, Teams, **Wochenstunden**), deaktivieren statt löschen.
- **Wochenkapazität:** pro Person die vertragliche Wochenarbeitszeit (Standard 40 h, z. B. 32 h bei Teilzeit). Die Tabelle zeigt je Person Kapazität, in der gewählten Woche erfasste Zeit und einen Auslastungsbalken (grün). Mehr buchen ist erlaubt; dann ist der Balken rot und die Überschreitung steht darunter („+3h 00m“). Wochen lassen sich vor- und zurückblättern (Standard: aktuelle KW). Es bleibt immer mindestens ein aktiver Admin; man kann sich nicht selbst deaktivieren.
- **Teams:** anlegen, umbenennen, Mitglieder wählen, archivieren. Pro Team sichtbar: Anzahl Personen und Projekte.
- Änderungen an Teams wirken sofort auf alle Projekte, denen das Team zugewiesen ist.
- Deaktivierte Nutzer bleiben in Einträgen und Exporten sichtbar.
- Mitarbeiter sehen die Seite nur lesend.

### 3.9a Einstellungen (eigenes Konto)
- Erreichbar über das eigene Namenskürzel unten in der Seitenleiste.
- **Profil:** Name und E-Mail selbst ändern. Es ist derselbe Datensatz wie auf der Seite „Team“ – Änderungen erscheinen sofort überall (Teams, Projekte, Einträge, Exporte). E-Mails sind eindeutig.
- **Rolle & Teams:** nur Anzeige; ändern kann das nur ein Admin.
- **Passwort ändern:** Bereich vorhanden, aktiv mit dem Login (3.10).
- **Account löschen:** jede Person selbst (der letzte aktive Admin nicht). Löschen = **deaktivieren**: Anmeldung nicht mehr möglich, Person verschwindet aus Auswahllisten, Teams und Projekt-Mitgliederlisten. Zeiteinträge bleiben mit Namen erhalten; Projekt-Zuordnungen samt Stundensätzen bleiben im Hintergrund bestehen, damit Beträge alter Einträge stimmen. Ein Admin kann den Account reaktivieren.

### 3.10 Authentifizierung
- **Offen.** Für den MVP wird die einfachste tragfähige Lösung gewählt. Kandidaten:
  - Cloudflare Access mit Google- oder Microsoft-SSO
  - E-Mail-Magic-Link
- Anforderung unabhängig von der Methode: Jeder Nutzer ist eindeutig über seine E-Mail identifiziert, und Rollen werden in der App verwaltet.

---

### 3.12 Seitennavigation
- Schmale Leiste links mit Icons: Zeiterfassung, Projekte, Kunden, Team, Tags, (Exporte folgt); unten das eigene Namenskürzel (→ Einstellungen).
- Beim Überfahren mit der Maus (und bei Tastatur-Fokus) erscheint rechts neben jedem Icon ein Tooltip mit dem Seitennamen.

## 4. Nicht-funktionale Anforderungen

| Bereich | Anforderung |
|---|---|
| **Sprache & Format** | Deutsch; Datum `TT.MM.JJJJ`, Wochenstart Montag, Zahlen `1.234,50 €`, Dauer `7h 30m`. Zeitzone Europe/Berlin. |
| **Geräte** | Desktop zuerst (ab 1280 px optimiert). Mobil nutzbar für Timer starten/stoppen und Einträge anlegen. |
| **Performance** | Wochenansicht lädt in < 1 s; Speichern fühlt sich sofort an (optimistisches UI). |
| **Datenschutz** | Daten liegen in der EU (D1 mit EU-Jurisdiktion). Mitarbeiter sehen nur eigene Zeiten, Admins alle. |
| **Nachvollziehbarkeit** | Einträge speichern `erstellt von/am` und `geändert von/am`. |
| **Barrierefreiheit** | Tastaturbedienbar, Kontraste nach Geist-Vorgaben (mindestens WCAG AA). |
| **Backups** | D1 Time Travel (Point-in-Time-Recovery) aktiv. |

---

## 5. Design

- Grundlage ist das **Vercel Geist Design System**:
  - Farb-Tokens (10 Skalen à 10 Stufen)
  - Typo-Skala
  - Materials (Radien, Schatten)
  - Schriften **Geist Sans** (UI) und **Geist Mono** (Zahlen, Dauern, Beträge mit tabellarischen Ziffern)
- Projektfarben werden aus den Geist-Skalen gewählt. Blockfläche ist Stufe 700, Hover Stufe 800, die Schrift ist kontrastgerecht.
- Das Erfassungspanel nutzt das Material „modal“, Tooltips und Menüs die entsprechenden Materials.
- Nur Light Mode im MVP.
- Komponenten: `@vercel/geistcn` ist nicht öffentlich verfügbar. Umsetzung daher mit **Tailwind + eigenen Geist-Tokens** (`app/app.css`), Komponenten werden selbst gebaut bzw. mit shadcn/ui ergänzt. Kein Vercel-Logo, keine Vercel-Markenelemente.

---

## 6. Technik

| Bereich | Entscheidung |
|---|---|
| **Code** | GitHub-Repository |
| **Hosting** | Cloudflare Workers (Frontend + API, Static Assets) |
| **Deployment** | Cloudflare Workers Builds: Push auf `main` geht live, Pull Requests bekommen Preview-URLs |
| **Datenbank** | Cloudflare D1 (SQLite), EU-Jurisdiktion |
| **ORM / Migrationen** | Drizzle ORM, Migrationen versioniert im Repo |
| **Frontend** | React (React Router v7 Framework-Modus auf Workers oder Vite-SPA + Hono-API; finale Wahl beim Setup) |
| **Styling** | Tailwind CSS mit Geist-Tokens, Schrift über npm-Paket `geist` |
| **Exporte** | PDF serverseitig oder clientseitig generiert, XLSX über eine Bibliothek, CSV nativ (finale Wahl beim Setup) |
| **Auth** | offen (siehe 3.10) |

### Datenmodell (Entwurf)

```
users            id, email, name, role(admin|member), active,
                 weekly_capacity_minutes (Standard 2400 = 40 h), created_at
clients          id, name, color, archived_at, created_by, created_at
projects         id, client_id, name, color, use_client_color, description,
                 external_id (= Angebot Nr.), require_note, hourly_rate_cents,
                 budget_type(none|hours|money), budget_value,
                 archived_at, created_by, created_at
project_members  project_id, user_id, hourly_rate_cents (nullable = Projektsatz),
                 direct (true = einzeln zugewiesen, false = nur über Team)
tag_categories   id, name, archived_at, created_at
tags             id, name, category_id, archived_at
project_tag_categories  project_id, category_id
teams            id, name, archived_at, created_at
team_members     team_id, user_id
project_teams    project_id, team_id
time_entries     id, user_id, project_id, date, duration_minutes,
                 start_time, end_time (nullable), note,
                 timer_started_at (nullable),
                 created_at, created_by, updated_at, updated_by
time_entry_tags  time_entry_id, tag_id
settings         locked_until (Datum, nullable), agency_logo, updated_by, updated_at
```

- Dauern werden als ganze Minuten gespeichert, Stundensätze als Cent (Integer).
- Beträge werden nicht gespeichert, sondern immer aus Dauer × aktuellem wirksamem Satz berechnet.
- Ein laufender Timer ist ein Eintrag mit gesetztem `timer_started_at`. Pro Nutzer darf höchstens einer existieren.

---

## 7. Hauptabläufe (User Flows)

1. **Zeit nachtragen:**
   1. In der Wochenansicht unter die Blöcke eines Tages klicken.
   2. Projekt wählen.
   3. „1h 30m“ eintippen oder Schnellwahl nutzen.
   4. Notiz eingeben und speichern.
   5. Der Block erscheint und die Tagessumme aktualisiert sich.
2. **Mit Timer arbeiten:**
   1. „Neuer Eintrag“ öffnen, Projekt wählen, Timer starten und das Panel schließen.
   2. Der Timer läuft in der Kopfleiste weiter.
   3. Stoppen: Die Zeit wird gespeichert.
3. **Neues Projekt:**
   1. Projekte → „Neues Projekt“.
   2. Name und Kunde (ggf. neu anlegen) eingeben, Personen zuweisen, optional Satz, Budget und Tags.
   3. Anlegen: Das Projekt ist sofort im Erfassungspanel der zugewiesenen Personen auswählbar.
4. **Kunden-Export:**
   1. Projekt öffnen → „Exportieren“.
   2. Zeitraum, Format und Spalten wählen.
   3. Datei herunterladen.
5. **Monat abschließen (Admin):**
   1. Einstellungen → Sperre „bis 31.10.2026“ setzen.
   2. Der Zeitraum ist für alle Mitarbeiter gesperrt.

---

## 8. Entscheidungen & offene Punkte

### Geklärt (28.11.2026)

| Thema | Entscheidung |
|---|---|
| Sichtbarkeit von Sätzen und Beträgen | Zugewiesene Mitarbeiter und Admins |
| Schnellwahl | Addiert auf die aktuelle Dauer |
| Ziehen der Blockhöhe | 5-Minuten-Schritte |
| Budget | Nur Gesamtbudget, nicht wiederkehrend |
| Zeitraum-Sperre | Nur global |
| Export | Nur pro Projekt |
| Satzänderung | Wirkt rückwirkend auf alle Einträge |
| Projektrechte | Bearbeiten/Archivieren: Ersteller + Admin; Löschen: nur Admin, nur ohne Einträge |
| PDF-Kopf | Agentur-Logo, Kunde, Projekt, Angebot Nr., Zeitraum, Erstelldatum |
| Schnelles Ausfüllen | Zuletzt genutzte Projekte oben im Dropdown |
| Tags | Workspace-Tags in Kategorien; Projekte bekommen Kategorien zugewiesen (28.11.2026) |
| Bezeichnung | „Angebot Nr.“ statt „Externe ID“ (28.11.2026) |
| Stundensätze | Personen und Sätze getrennt; Modus kein / gleich für alle / individuell (28.11.2026) |
| Teams | Teams auf eigener Seite; Team im Projekt = alle Mitglieder automatisch dabei (28.11.2026) |
| Account löschen | = Deaktivieren, Name an Einträgen bleibt; jede Person selbst (28.11.2026) |
| Wochenkapazität | Pro Person, Standard 40 h, Überschreitung erlaubt und rot markiert (28.11.2026) |
| Lange Timer | Keine Rückfrage bei Timern über Mitternacht oder > 12 h – nicht benötigt (28.11.2026) |

### Noch offen

| # | Frage | Annahme bis zur Klärung |
|---|---|---|
| 1 | Login-Methode | Einfachste Lösung; Entscheidung später |
| 2 | ~~Lizenz `@vercel/geistcn`~~ | Geklärt: nicht öffentlich auf npm. Umgesetzt mit Tailwind + eigenen Geist-Tokens + Schrift `geist` (OFL) |
| 3 | Nur ein Timer pro Person gleichzeitig? | Ja; ein neuer Timer stoppt und speichert den laufenden |

### Hinweis
Rückwirkende Satzänderungen und die globale Sperre spielen zusammen: Eine Satzänderung ändert auch die Beträge in bereits gesperrten (abgerechneten) Monaten. Neu erzeugte Exporte für diese Monate weichen dann von bereits versendeten ab.

---

## 9. Technische Schuld (aus Code-Review vom 28.11.2026)

Bewusst für nach dem MVP zurückgestellt:

| # | Thema | Auswirkung | Lösungsidee |
|---|---|---|---|
| 1 | **Entwicklungs-Login:** Ohne Anmeldung gilt der erste Admin, `/dev-user` erlaubt freien Nutzerwechsel | Kritisch, sobald echte Daten drin sind | Mit dem Login (3.10) ersetzen; Fallback auf Admin entfernen |
| 2 | **Projektliste/Kundenliste summieren alle Zeiteinträge** bei jedem Aufruf | Wächst mit der Datenmenge; nach 1–2 Jahren langsamer und teurer (D1-Lesekontingent) | Erst filtern, dann summieren; langfristig Summen pro Projekt mitführen |
| 3 | **Gleichzeitiges Bearbeiten** (Projekt, Eintrag) überschreibt still – letzte Änderung gewinnt | Selten; kann z. B. Sätze unbemerkt zurücksetzen | Versionsprüfung beim Speichern („wurde inzwischen geändert“) |
| 4 | **Kundennamen** ohne Eindeutigkeitsregel in der Datenbank | Gleichzeitiges Anlegen kann Duplikate erzeugen | Eindeutigen Index per Migration ergänzen |

Bereits behoben (28.11.2026): atomare Batches für Projekte, Einträge, Teams; Team-Abgleich mit zwei Abfragen statt einer pro Projekt; freundliche Meldungen statt Fehler 500 bei parallelen Timer-Starts und doppelten Namen.

## 10. Später (nach dem MVP)

- **Vor echten Daten:** Wechsel auf Cloudflare Workers Paid (30 statt 7 Tage Time Travel, keine Tageslimits), tägliches automatisches Backup der D1-Datenbank nach R2 (z. B. 1 Jahr Aufbewahrung) plus regelmäßige Kopie außerhalb von Cloudflare, Zwei-Faktor-Anmeldung für Cloudflare und GitHub
- Papierkorb für gelöschte Zeiteinträge

- SSO und Login-Ausbau
- Dark Mode
- CSV-Import von Projekten und Kunden
- Dashboard und Reports (Auslastung pro Mitarbeiter, Soll/Ist-Arbeitszeit)
- Wiederkehrende Budgets und Budget-Benachrichtigungen
- Export über mehrere Projekte eines Kunden
- Zeitraum-Sperre pro Projekt
- Freigabe-Workflow
- Inbox und Benachrichtigungen
- Autofill und Vorschläge für Einträge
- Englische Oberfläche
