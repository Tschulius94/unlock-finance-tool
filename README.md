# 🎪 UNLOCK Finance – unlock.family

Finanzverwaltung für das unlock.family Festival.
Mitglieder können Ausgaben und Einnahmen einreichen, der Kassenwart verwaltet alles.

---

## Tech-Stack

- **Next.js 14** (App Router) – wird am Domain-Root ausgeliefert
- **PostgreSQL** + **Prisma** ORM
- **iron-session** für Authentifizierung (cookie-basiert, keine Accounts)
- **Tailwind CSS** – Dark Theme, mobile-first
- **Recharts** – Einnahmen/Ausgaben-Tortendiagramme
- **Docker + Docker Compose** für Self-Hosting

---

## 1. Lokale Entwicklung

### Voraussetzungen
- Node.js 20+
- PostgreSQL (lokal oder via Docker)

### Setup

```bash
# 1. Abhängigkeiten installieren
npm install

# 2. Umgebungsvariablen anlegen
cp .env.example .env
# .env bearbeiten und Passwörter/Session-Secret setzen

# 3. Datenbank-Migrationen ausführen
npx prisma migrate dev --name init

# 4. Kategorien einspielen
npm run db:seed

# 5. Dev-Server starten
npm run dev
```

Die App läuft dann unter: **http://localhost:3000**

### Umgebungsvariablen (`.env`)

| Variable | Beschreibung |
|---|---|
| `DATABASE_URL` | PostgreSQL-Verbindungsstring |
| `MEMBER_PASSWORD` | Passwort für Mitglieder |
| `TREASURER_PASSWORD` | Passwort für den Kassenwart |
| `SESSION_SECRET` | Zufälliger String, mind. 32 Zeichen |
| `FESTIVAL_YEAR` | Aktuelles Festivaljahr (z. B. `2026`) |
| `NEXT_PUBLIC_BASE_PATH` | **Leer lassen.** Die App wird am Domain-Root ausgeliefert |

> ⚠️ `NEXT_PUBLIC_BASE_PATH` muss leer bleiben. Ein gesetzter Wert (z. B.
> `/finanzen`) lässt jeden API-Call und jede Seite ins 404 laufen, weil
> `basePath` nicht mehr in der `next.config.js` steht – siehe
> [Betrieb unter einem Unterpfad](#betrieb-unter-einem-unterpfad).

---

## 2. Vercel-Deployment (Testing)

### Schritt-für-Schritt

```bash
# 1. Repository auf GitHub pushen
git push origin main

# 2. Vercel-Projekt anlegen
#    → vercel.com → "New Project" → GitHub-Repo importieren

# 3. Umgebungsvariablen in Vercel setzen:
#    DATABASE_URL        → z. B. Vercel Postgres oder Railway (Free Tier)
#    MEMBER_PASSWORD     → Wunschpasswort
#    TREASURER_PASSWORD  → Wunschpasswort
#    SESSION_SECRET      → mind. 32 zufällige Zeichen
#    FESTIVAL_YEAR       → 2026
#    NEXT_PUBLIC_BASE_PATH → leer lassen (nicht setzen)

# 4. Deploy auslösen
```

### Datenbank: Vercel Postgres

Im Vercel-Dashboard: **Storage → Create Database → Postgres**
→ `DATABASE_URL` wird automatisch gesetzt.

Anschließend Migrationen ausführen:

```bash
npx prisma migrate deploy
npm run db:seed
```

### Datenbank: Railway (kostenlose Alternative)

1. [railway.app](https://railway.app) → "New Project" → PostgreSQL
2. Verbindungsstring kopieren → als `DATABASE_URL` in Vercel eintragen
3. Migrationen und Seed lokal ausführen (mit Railway-`DATABASE_URL`)

---

## 3. Self-Hosted Docker-Deployment (Produktion)

### Voraussetzungen
- Docker + Docker Compose installiert
- Nginx als Reverse Proxy

### Deployment

```bash
# 1. Repository auf den Laptop-Server klonen
git clone https://github.com/dein-org/unlock-ev-finanzen.git
cd unlock-ev-finanzen

# 2. .env anlegen
cp .env.example .env
nano .env  # Passwörter und SESSION_SECRET anpassen!

# 3. App bauen und starten
docker compose up -d --build

# Die App läuft jetzt auf Port 3000
# Migrationen und Seed werden beim Start automatisch ausgeführt
```

### Nginx Reverse Proxy

`/etc/nginx/sites-available/festival-finance`:

```nginx
server {
    listen 80;
    server_name finanzen.dein-server.local;

    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
ln -s /etc/nginx/sites-available/festival-finance /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
```

Die App ist erreichbar unter: **http://finanzen.dein-server.local**

### Betrieb unter einem Unterpfad

Die App kennt keinen Basis-Pfad mehr (`basePath` wurde aus der
`next.config.js` entfernt). Ein Reverse Proxy, der nur ein Präfix wegschneidet
(`location /finanzen` → `proxy_pass`), funktioniert deshalb **nicht**: alle
Asset-URLs (`/_next/…`), internen Links und Redirects zeigen weiterhin auf den
Domain-Root und laufen ins Leere.

Empfohlen ist eine eigene (Sub-)Domain wie oben. Soll es zwingend ein
Unterpfad sein, muss `basePath: '/finanzen'` wieder in die `next.config.js`
**und** `NEXT_PUBLIC_BASE_PATH=/finanzen` in die `.env` – beides zusammen, sonst
bricht die App.

### Nützliche Docker-Befehle

```bash
# Status prüfen
docker compose ps

# Logs anzeigen
docker compose logs -f app

# Stoppen
docker compose down

# Neu bauen (nach Code-Update)
docker compose up -d --build
```

---

## 4. Migration: Von Vercel auf eigenen Laptop-Server

### Schritt 1: Datenbank-Backup auf Vercel erstellen

```bash
# Lokal ausführen (mit Vercel DATABASE_URL)
pg_dump "$VERCEL_DATABASE_URL" > backup.sql

# Oder via Vercel CLI:
vercel env pull .env.vercel
source .env.vercel
pg_dump "$DATABASE_URL" > backup.sql
```

### Schritt 2: Backup auf den Laptop-Server übertragen

```bash
scp backup.sql user@laptop-server:/home/user/backup.sql
```

### Schritt 3: Docker-Stack starten (nur die Datenbank)

```bash
# Auf dem Laptop-Server:
docker compose up -d db
# Warten bis DB bereit ist
sleep 5
```

### Schritt 4: Backup einspielen

```bash
docker compose exec -T db psql -U festivalfinance festivalfinance < backup.sql
```

### Schritt 5: App starten

```bash
docker compose up -d app
```

### Schritt 6: Umgebungsvariablen anpassen

In der `.env` auf dem Laptop-Server:
```
DATABASE_URL=postgresql://festivalfinance:festivalfinance@db:5432/festivalfinance
MEMBER_PASSWORD=... (gleich wie auf Vercel)
TREASURER_PASSWORD=...
SESSION_SECRET=... (gleich wie auf Vercel, sonst werden alle Sessions ungültig)
FESTIVAL_YEAR=2026
NEXT_PUBLIC_BASE_PATH=
```

### Schritt 7: Verifikation

```bash
# Logs prüfen
docker compose logs app

# Datenbank-Inhalt prüfen
docker compose exec db psql -U festivalfinance -c "SELECT COUNT(*) FROM \"Expense\";"
```

---

## 5. Docker Volume sichern und wiederherstellen

### Backup des Volumes

```bash
# Volume-Backup als tar-Archiv
docker run --rm \
  -v unlock_ev_finanzen_postgres_data:/data \
  -v $(pwd):/backup \
  alpine tar czf /backup/postgres_backup_$(date +%Y%m%d).tar.gz -C /data .
```

### Volume wiederherstellen

```bash
docker compose down

docker run --rm \
  -v unlock_ev_finanzen_postgres_data:/data \
  -v $(pwd):/backup \
  alpine sh -c "rm -rf /data/* && tar xzf /backup/postgres_backup_YYYYMMDD.tar.gz -C /data"

docker compose up -d
```

---

## Benutzerrollen

| Rolle | Zugang | Funktionen |
|---|---|---|
| **Mitglied** | Passwort: `MEMBER_PASSWORD` | Ausgabe/Einnahme einreichen, Übersicht anzeigen |
| **Kassenwart** | Passwort: `TREASURER_PASSWORD` | Alles + Tickets verwalten, CSV-Export, Kategorien |

---

## Seiten-Übersicht

| Pfad | Beschreibung | Zugang |
|---|---|---|
| `/login` | Anmeldeseite | Öffentlich |
| `/dashboard` | Finanzübersicht (Kennzahlen, Tortendiagramme) | Alle |
| `/ausgabe-einreichen` | Ausgaben-Formular | Alle |
| `/einnahme-einreichen` | Einnahmen-Formular | Alle |
| `/liste` | Alle Buchungen mit Filtern | Alle |
| `/budget` | Plan-/Ist-Budget je Kategorie | Alle |
| `/kategorie-vorschlagen` | Neue Ober-/Unterkategorie vorschlagen | Alle |
| `/verwaltung` | Ticket-Liste mit Filtern | Kassenwart |
| `/verwaltung?categoryPending=true` | Nur Buchungen ohne gültige Kategorie | Kassenwart |
| `/verwaltung/kategorien` | Kategorien & Vorschläge | Kassenwart |
| `/verwaltung/export?type=expenses` | CSV-Export Ausgaben | Kassenwart |
| `/verwaltung/export?type=income` | CSV-Export Einnahmen | Kassenwart |
| `/verwaltung/export/receipts` | ZIP-Export aller Belege eines Zeitraums | Kassenwart |

---

## Entwicklung

```bash
# Prisma Studio (DB-Browser)
npm run db:studio

# Prisma Migrationen generieren (nach Schema-Änderungen)
npx prisma migrate dev --name beschreibung

# Linting
npm run lint
```

---

## Zahlungswege und Status einer Ausgabe

Beim Einreichen wird gefragt, **wie** die Ausgabe bezahlt wird. Daraus ergibt
sich, was noch zu tun ist – der Status wird nie von Hand gesetzt:

| Zahlungsweg (`paymentMode`) | Bedeutung | Startstatus |
|---|---|---|
| `reimbursement` | Mitglied hat privat ausgelegt, Verein erstattet | `pending` |
| `association_pay` | Rechnung liegt vor, Verein muss noch überweisen | `open_payment` |
| `already_paid` | Wurde bereits vom Vereinskonto bezahlt | `paid` |

Bei `reimbursement` ist die IBAN Pflicht. Bei `association_pay` muss bestätigt
werden, dass die Zahlungsmodalitäten an eine im Konto bevollmächtigte Person
weitergegeben wurden; zusätzlich kann eine Rechnung als zweites Dokument
hochgeladen werden (getrennt vom Kassenzettel gespeichert und im Detail-Modal
des Kassenwarts direkt sichtbar).

Die vier Status:

| Status | Anzeige | Nächster Schritt |
|---|---|---|
| `pending` | 🟡 Erstattung offen | Kassenwart markiert „Erstattet“ |
| `open_payment` | 🧾 Zu bezahlen | Kassenwart markiert „Bezahlt“ |
| `reimbursed` | ✅ Erstattet | – (zurücksetzbar) |
| `paid` | 💳 Bezahlt | – (zurücksetzbar) |

„Zurücksetzen“ führt zurück auf `pending` (bei `reimbursement`) bzw.
`open_payment` (sonst).

Das Feld `reimbursementNeeded` bleibt für Altdaten und den CSV-Export erhalten,
wird aber immer aus dem Zahlungsweg abgeleitet
(`paymentMode === "reimbursement"`).

---

## Kategorien: Ober-/Unterkategorien

Kategorien sind zweistufig: jede Kategorie hat entweder keine Elternkategorie
(**Oberkategorie**, z. B. „Stages“) oder zeigt auf eine Oberkategorie
(**Unterkategorie**, z. B. „Bühnenbau“ unter „Stages“). Beim Einreichen einer
Ausgabe/Einnahme werden beide Namen auf dem Eintrag gespeichert (`category` =
Unterkategorie, `categoryParent` = Oberkategorie), damit Auswertungen (z. B.
die Tortendiagramme in der Übersicht) unabhängig vom späteren Zustand der
Kategorienliste funktionieren.

### Vorschläge aus den Formularen

Beide Dropdowns (Ober- und Unterkategorie) enthalten einen Eintrag
„➕ Neue … vorschlagen“. Wird er gewählt, erscheint direkt daneben ein
Textfeld; die Buchung wird sofort mit den vorgeschlagenen Namen gespeichert und
als **Kategorie offen** (`categoryPending`) markiert. Der Kassenwart sieht
solche Buchungen hervorgehoben, kann sie über „Nur ohne Kategorie“ filtern und
löst sie auf, indem er den Vorschlag unter *Kategorien* freigibt oder die
Buchung von Hand umkategorisiert. Wird eine neue Oberkategorie mit
vorgeschlagen (`parentIsNew`), legt das Akzeptieren beide Ebenen an.

Jeder Vorschlag zeigt in der Kassenwart-Ansicht, wie viele Buchungen bereits
auf diesen Namen laufen. **Ablehnen räumt diese Buchungen nicht auf** – sie
bleiben als „Kategorie offen“ stehen und müssen neu zugeordnet werden; die
Seite verlinkt danach direkt auf die betroffene Liste.

Ohne konkrete Buchung geht das auch über die Seite
`/kategorie-vorschlagen`, die allen Rollen offensteht.

### Kategorien löschen

Löschen entfernt die Kategorie **wirklich** aus der Datenbank (kein
Soft-Delete). Das ist nötig, weil `@@unique([name, type])` über die gesamte
Tabelle gilt: eine bloß deaktivierte Zeile würde den Namen weiter blockieren
und z. B. verhindern, dass „Technik“ als Oberkategorie angelegt wird, solange
irgendwo noch eine gelöschte Unterkategorie „Technik“ liegt.

Verweisen noch Buchungen auf die Kategorie, antwortet die API mit **409** und
den konkreten Zahlen; erst ein zweiter Aufruf mit `?force=true` löscht. Dann
gilt:

- Unterkategorien einer Oberkategorie verschwinden mit (`onDelete: Cascade`)
- hinterlegte `CategoryBudget`-Zeilen verschwinden ebenfalls – gewollt
- betroffene Ausgaben/Einnahmen bleiben erhalten, werden aber auf
  `categoryPending: true` gesetzt und müssen neu zugeordnet werden

### Kategorien-Seite: Bedienkonzept

Anlegen passiert dort, wo man gerade ist – es gibt keine Formulare mehr oben
auf der Seite. Jede Oberkategorie-Karte hat als letzte Zeile eine dezente,
dauerhaft sichtbare Zeile „+ Unterkategorie“; ein Klick macht daraus ein
Eingabefeld mit Autofokus. Enter speichert und lässt das Feld für den
nächsten Eintrag geöffnet und geleert, Escape oder ein Blur bei leerem Feld
schließt es wieder. Unter jedem Baum steht eine gleichartige Karte
„+ Oberkategorie“. Typ und (bei Unterkategorien) Elternkategorie ergeben sich
immer aus dem Kontext, es müssen keine Auswahlfelder mehr ausgefüllt werden.

Ein sticky Suchfeld oben filtert beide Bäume nach Name; trifft eine
Unterkategorie zu, bleibt ihre Oberkategorie sichtbar. Oberkategorie-Karten
lassen sich per Chevron ein-/ausklappen (Klappzustand wird im Browser
gemerkt), mit der Anzahl ihrer Unterkategorien im Kopf. Pro Kategorie steht
rechts klein und grau, wie viele Buchungen auf sie laufen und welches Budget
für das laufende Kalenderjahr hinterlegt ist. Deaktivierte Kategorien
(technisch weiterhin möglich, aber über kein Formular mehr erzeugbar) stehen
gesammelt in einem eingeklappten Abschnitt „Deaktiviert (n)“ am Ende jedes
Baums. Anlegen, Umbenennen, Löschen und Aktivieren aktualisieren die Ansicht
direkt (kein Neuladen der Seite, keine verlorene Scrollposition).

### Datenbank befüllen

`prisma/seed.ts` (bzw. `prisma/seed-docker.js` für Docker-Deployments) spielt
die Grundausstattung an Kategorien **nur bei komplett leerer Kategorien-Tabelle**
ein. Ist schon mindestens eine Kategorie vorhanden, wird der Seed übersprungen –
sonst kämen gelöschte Kategorien bei jedem Deploy zurück.

```bash
# Grundausstattung einspielen (nur wenn noch keine Kategorie existiert)
npm run db:seed

# Komplettes Zurücksetzen der Datenbank (alle Tabellen, alle Daten!)
npx prisma migrate reset
# → wendet alle Migrationen neu an und ruft anschließend automatisch
#   `npm run db:seed` auf (bestätigen mit "y")

# Im Docker-Setup läuft die Seed-Datei bei jedem Container-Start automatisch
# (siehe docker-start.sh) und überspringt sich dort ab dem zweiten Start selbst.
docker compose exec app node prisma/seed-docker.js
```

---

## Export: CSV und Belege

### CSV-Export (`/verwaltung/export`)

`GET /verwaltung/export?type=expenses|income` akzeptiert zusätzlich:

| Parameter | Bedeutung |
|---|---|
| `year=YYYY` | Kalenderjahr; ohne Angabe das laufende Jahr |
| `from=YYYY-MM-DD&to=YYYY-MM-DD` | freier Zeitraum, hat Vorrang vor `year` |
| `basis=calendar\|festival` | Standard `calendar` |

Mit `basis=calendar` (Standard) wird über `Expense.purchaseDate` bzw.
`Income.incomeDate` gefiltert – das ist die **steuerlich relevante Basis**
(EÜR/tax reporting läuft immer über das tatsächliche Kauf-/Einnahmedatum).
Mit `basis=festival` filtert der Export wie bisher über `festivalYear`, ein
freies Label, das vom tatsächlichen Datum abweichen kann. Die beiden
Buttons auf `/verwaltung` verlinken auf das laufende Kalenderjahr
(`CSV Ausgaben 2026 ↓`). Die CSV-Erzeugung selbst liegt in
`lib/csvExport.ts` (`buildExpenseCsv`/`buildIncomeCsv`), BOM und
Semikolon-Trennung sind unverändert.

### Beleg-Dateinamen

Belege liegen weiterhin unverändert unter ihrem technischen Namen
(`uploads/receipts/{typ}/{id}[-payment].{ext}`) auf der Platte – nur beim
Ausliefern (Detail-Ansicht, ZIP-Export) bekommen sie einen sprechenden Namen
über `lib/receiptNaming.ts`:

```
{YYYY-MM-DD}_{Zahlungsempfänger}_{Beschreibung}_{Betrag}EUR_{beleg|rechnung}_{id6}.{ext}
```

z. B. `2026-03-14_Baumarkt-Meyer_Buehnenholz_42-50EUR_beleg_9fk2a1.webp`.
Umlaute/ß werden transliteriert (ä→ae, ö→oe, ü→ue, ß→ss), übrige Sonderzeichen
zu `-` zusammengefasst; Zahlungsempfänger und Beschreibung sind auf 30 bzw.
40 Zeichen gekürzt, `id6` sind die letzten 6 Zeichen der Buchungs-ID.

### ZIP-Export aller Belege (`/verwaltung/export/receipts`)

`GET /verwaltung/export/receipts` (nur Kassenwart) packt alle Belege eines
Zeitraums in ein ZIP-Archiv:

| Parameter | Bedeutung |
|---|---|
| `year=YYYY` | Kalenderjahr; ohne Angabe (und ohne `from`/`to`) das laufende Jahr |
| `from=YYYY-MM-DD&to=YYYY-MM-DD` | freier Zeitraum, hat Vorrang vor `year` |
| `type=all\|expenses\|income` | Standard `all` |
| `count=true` | liefert nur eine Vorschau als JSON (`entryCount`, `fileCount`, `missingCount`, `estimatedBytes`), ohne das ZIP zu bauen |

Der Zeitraum läuft immer über `purchaseDate`/`incomeDate` (Kalenderbasis).
Das Archiv (`belege-{Jahr oder von_bis_bis}.zip`) enthält:

```
belege-2026/
  ausgaben/            Belege + ggf. Rechnungen (bei paymentInfoPath)
  einnahmen/           Belege der Einnahmen
  _uebersicht.csv      wie der normale CSV-Export, plus Spalte "Dateiname"
  _fehlende-belege.csv alle Buchungen im Zeitraum ohne Beleg
  _fehler.txt          nur vorhanden, wenn eine in der DB verzeichnete Datei
                        auf der Platte fehlte
```

Aus Sicherheitsgründen (Speicher/Zeit) bricht der Export bei mehr als 800
Dateien mit **400** ab und bittet, den Zeitraum einzuschränken. Auf
`/verwaltung` steht dafür eine eigene Bedienzeile mit Jahres-/Zeitraum- und
Typ-Auswahl sowie einer live aktualisierten Vorschau.

## Budget: Ober-Rahmenbudget vs. Summe der Unterkategorien

Eine Oberkategorie kann ein eigenes Rahmenbudget bekommen (`CategoryBudget` auf
ihrer eigenen `categoryId`). Ist eines gesetzt, gilt **das** als ihr geplanter
Betrag; ist keines gesetzt, gilt stattdessen die Summe der Budgets ihrer
Unterkategorien. Die Summe der Unterkategorien wird auf der Budgetseite immer
zusätzlich angezeigt, auch wenn ein Rahmen gesetzt ist – so fällt sofort auf,
wenn die Unterkategorien den Rahmen überschreiten.

Die Jahresabgrenzung folgt – wie bei den Auswertungen im Dashboard – dem
Kalenderjahr von `Expense.purchaseDate`, nicht `festivalYear`.

## Version

Die in der Navigationsleiste angezeigte Versionsnummer (`v1.3.0`) stammt aus
`package.json` und wird zusammen mit dem Build-Datum in `next.config.js` als
`NEXT_PUBLIC_APP_VERSION`/`NEXT_PUBLIC_BUILD_DATE` zur Build-Zeit fest in die
App eingebacken (kein Auslesen zur Laufzeit) – ein `npm version` oder manuelles
Hochzählen in `package.json` reicht, das Datum stempelt sich beim nächsten
`next build` von selbst.

---

*unlock e.V. – UNLOCK Finance · MIT License*
