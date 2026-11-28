# Veranstaltungen
<!--
documentation-metadata
audience: Veranstaltungsteilnehmer; Veranstaltungsorganisatoren
owner: event feature maintainers
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: canonical Access, page admission, protected information and feature-specific actions checked against current source and locale labels
source-anchors: src/backend/controller/eventController.ts; src/frontend/features/event/; src/frontend/components/entity/EntitySettingsDialog.vue; src/common/locales/; src/frontend/components/entity/PermissionCreationEditor.vue; src/frontend/; src/backend/controller/helpController.ts; src/backend/modules/event/reading/reading.ts; src/backend/modules/event/participation/registration.ts; src/backend/modules/invoice/authority.ts
heading-anchors: 1:events-guide; 2:choose-your-task; 2:join-and-register-for-an-event; 3:1-open-the-invitation; 3:2-review-the-event-information; 3:3-complete-register-for-this-event; 3:dietary-information; 2:change-or-cancel-your-registration; 3:what-the-binding-deadline-changes; 2:what-appears-after-registration; 2:create-an-event; 3:creation-fields; 3:deadline-and-dietary-switches; 2:review-permissions-before-sharing; 2:share-the-event; 2:change-event-properties; 2:open-the-administration-dashboard; 2:manage-registrations; 3:view-and-filter-participants; 3:adjust-or-remove-a-registration; 2:create-a-late-registration-link; 2:link-plans-and-lists-to-the-event; 3:choose-an-event; 2:export-the-participant-list; 2:header-image-duplication-and-deletion; 2:archive-or-restore-the-event; 2:troubleshooting; 3:i-cannot-see-the-registration-form; 3:i-cannot-update-or-cancel-after-the-deadline; 3:a-related-plan-or-list-is-missing; 3:i-cannot-open-or-use-the-administration-dashboard; 3:participant-information-is-visible-to-more-people-than-expected
next-review: event-visible-UI-or-behavior-change
-->

Mit einer Veranstaltung sammelst du Anwesenheitstage, optionale Ernährungsangaben sowie zugehörige Pack-, Aktivitäten- und Fahrtenpläne.

## Deine Aufgabe wählen

- [Einer Veranstaltung beitreten und dich anmelden](#join-and-register-for-an-event)
- [Deine Anmeldung ändern oder stornieren](#change-or-cancel-your-registration)
- [Eine Veranstaltung erstellen](#create-an-event)
- [Veranstaltungseigenschaften ändern](#change-event-properties)
- [Anmeldungen verwalten](#manage-registrations)
- [Einen Nachmeldelink erstellen](#create-a-late-registration-link)
- [Kostenpools und gemeinsame Zahlungen verwenden](INVOICE_POOLS.md)
- [Pack-, Aktivitäten- und Fahrtenlisten verknüpfen](#link-plans-and-lists-to-the-event)
- [Die Teilnehmerliste exportieren](#export-the-participant-list)
- [Die Veranstaltung archivieren oder wiederherstellen](#archive-or-restore-the-event)

## Einer Veranstaltung beitreten und dich anmelden

### 1. Die Einladung öffnen

Öffne den Veranstaltungslink des Organisators. Öffentliche Veranstaltungen öffnen direkt. Bist du abgemeldet und ist die Veranstaltung privat, melde dich an oder wähle **Als Gast fortfahren**, falls angeboten.

Gib als Gast möglichst eine E-Mail-Adresse an und bewahre den privaten Gastlink auf. Adresse und Link ermöglichen die spätere Rückkehr zur selben Anmeldung. Den vollständigen Gast- und Wiederherstellungsablauf beschreibt [Erste Schritte](GETTING_STARTED.md#join-an-invitation-as-a-guest).

### 2. Die Veranstaltungsinformationen prüfen

Oben auf der Veranstaltungsseite können stehen:

- Datum und Ort;
- **Maximale / angemeldete Teilnehmerzahl**, wenn eine Höchstzahl festgelegt wurde;
- **Verbindliche Anmeldefrist**, sowohl in der Veranstaltungszeitzone als auch in deiner Zeitzone;
- eine laufende Rückwärtszählung bis zur Frist;
- Beschreibung und Kopfzeilenbild.

Der Eigentümer wird nicht automatisch Teilnehmer. Möchte er teilnehmen, muss er sich gewöhnlich anmelden, damit Anwesenheit, Ernährungsangaben und Kapazitätsplatz berücksichtigt werden.

### 3. **Für diese Veranstaltung anmelden** ausfüllen

Trage ein:

1. **Anreisedatum** — deinen ersten Anwesenheitstag.
2. **Abreisedatum** — deinen letzten Anwesenheitstag.
3. Ernährungsangaben, falls der Organisator sie verlangt.
4. Wähle **Anmeldung speichern**, prüfe die vorgeschlagene Anmeldung und bestätige.

An- und Abreise sind Pflichtfelder. Beide müssen innerhalb des Veranstaltungszeitraums liegen; Anreise darf nicht nach Abreise liegen.

Ist **Maximale Teilnehmerzahl** erreicht, zeigt Surveyor **Diese Veranstaltung ist ausgebucht.** Neue Anmeldungen sind gesperrt. Bestehende Teilnehmer können ihre Anmeldung weiterhin öffnen und im Rahmen der unten beschriebenen Fristregeln aktualisieren. Eine Warteliste gibt es nicht.

### Ernährungsangaben

Wenn **Ernährungsangaben bei der Anmeldung verlangen** aktiviert ist, wähle mindestens eine Ernährungsform:

- **Fleisch** — Fleisch;
- **Fisch** — Fisch;
- **Vegetarisch** — vegetarisch;
- **Vegan** — vegan.

Fleisch und Fisch dürfen gemeinsam gewählt werden. Vegetarisch kann nicht mit Fleisch, Fisch oder vegan kombiniert werden. Vegan kann nicht mit Fleisch, Fisch oder vegetarisch kombiniert werden.

Zusätzlich kannst du **Halal**, **Koscher** oder **Allergien** wählen. Bei Allergien sind die Einzelheiten unter **Allergien (falls ausgewählt)** einzutragen. Dafür stehen bis zu 4.000 Zeichen zur Verfügung.

Hat der Organisator Ernährungskommentare aktiviert, kannst du bei **Weitere Ernährungskommentare (optional)** **Kommentar** auswählen und die Erläuterung unter **Kommentar (falls ausgewählt)** eingeben. Auch hier sind bis zu 4.000 Zeichen möglich.

Behandle Allergie- und Ernährungskommentare als sensible personenbezogene Daten. Der Organisator kann Ernährungsdaten, Kontaktdaten und Anwesenheitsdaten getrennt freigeben.

## Deine Anmeldung ändern oder stornieren

Nach der Anmeldung zeigt die Seite **Ihre Anmeldung**.

Zum Ändern:

1. Bearbeite **Anreise ändern** und **Abreise ändern**.
2. Aktualisiere gegebenenfalls angezeigte Ernährungsfelder.
3. Wähle **Aktualisieren**, prüfe die Änderungen und bestätige.

Zum Zurückziehen wählst du **Anmeldung stornieren** und bestätigst.

### Was die verbindliche Frist ändert

Vor der verbindlichen Frist sind Anmeldung, Änderung und Stornierung im Rahmen der Zugriffsregeln möglich.

Nach der Frist:

- Neue Teilnehmer benötigen einen aktiven Nachmeldelink eines Organisators.
- Anwesenheitstage lassen sich nur mit aktiviertem **Änderung der Anreisedaten nach Fristablauf erlauben** ändern.
- Ernährungswahl und Notizen lassen sich nur mit aktiviertem **Änderung der Ernährungsangaben nach Fristablauf erlauben** ändern.
- Stornieren geht nur mit aktiviertem **Abmeldung nach Fristablauf erlauben**.

Ohne verbindliche Frist schränken diese Schalter gewöhnliche eigene Änderungen nicht ein.

Ein Nachmeldelink umgeht ausschließlich die verbindliche Frist. Er umgeht weder Kapazität, Pflichtfelder, Berechtigungen, Ablauf, Widerruf noch seine erlaubte Nutzungszahl.

## Was nach der Anmeldung erscheint

Ein angemeldeter Teilnehmer kann sehen:

- **Teilnehmende**, mit den Informationen, die das aktive Profil lesen darf;
- **Aktivitäten und Listen**, wenn das Profil verknüpfte Einträge der Veranstaltung sehen und den jeweiligen Plan oder die jeweilige Liste öffnen darf;
- **Rechnungspools und Zahlungen**, wenn Kostenpools verwendet werden.

[Kostenpools und Zahlungen](INVOICE_POOLS.md) erklärt Belegeinreichung mit Fortschrittsanzeige, Teilnehmerfaktoren, Übernahmen und Zuschläge/Rabatte, Berechnungsvorschauen, Übernahme bereits gebuchter Zahlungen, Rücknahme unberechneter Änderungen, Abrechnungs-E-Mails und Belegaufbewahrung.

## Eine Veranstaltung erstellen

Du brauchst ein angemeldetes vollständiges Konto. Das aktive Profil wird Eigentümer; Gastprofile können keine Veranstaltung erstellen.

1. Öffne oben **Neu**.
2. Wähle unter **Planen und entscheiden** **Veranstaltung**.
3. Fülle das Erstellungsformular aus.
4. Öffne **Zugriff** und prüfe insbesondere die Sichtbarkeit von Teilnehmerdaten.
5. Wähle **Veranstaltung erstellen**.

### Felder bei der Erstellung

| Feld | Eingabe |
|---|---|
| **Titel** | Pflichtname, höchstens 255 Zeichen. |
| **Startdatum** | Erster Veranstaltungstag, erforderlich. |
| **Enddatum** | Letzter Tag, erforderlich und nicht vor dem Startdatum. |
| **Ort (optional)** | Ortsangabe bis 255 Zeichen. |
| **Maximale Teilnehmerzahl (optional)** | Positive ganze Höchstzahl. Leer bedeutet keine Kapazitätsgrenze. |
| **Verbindliche Anmeldefrist (optional)** | Datum und Uhrzeit, nach denen gewöhnliche eigene Neuanmeldungen schließen. |
| **Zeitzone** | Erforderliche Zeitzone zur Interpretation und Anzeige der Frist. Surveyor zeigt Teilnehmern zusätzlich die entsprechende Zeit ihrer eigenen Zeitzone. |
| **Beschreibung (optional)** | Veranstaltungsdetails bis 16.000 Zeichen. |
| **Kopfbild (optional)** | JPEG, PNG oder GIF bis 10 MiB. |
| **Zugriff** | Anfangsauswahl für den Seitenzugang, die Anmeldung und geschützte Informationen. |

### Frist- und Ernährungsschalter

| Schalter | Wirkung |
|---|---|
| **Änderung der Anreisedaten nach Fristablauf erlauben** | Bestehende Teilnehmer dürfen An- und Abreise nach der Frist ändern. |
| **Abmeldung nach Fristablauf erlauben** | Bestehende Teilnehmer dürfen nach der Frist stornieren. |
| **Ernährungsangaben bei der Anmeldung verlangen** | Die Anmeldung zeigt Ernährungsformen und Anforderungen. |
| **Ernährungskommentare bei der Anmeldung erlauben** | Die Anmeldung bietet zusätzlich eine optionale Kommentarauswahl und ein Textfeld. |
| **Änderung der Ernährungsangaben nach Fristablauf erlauben** | Bestehende Teilnehmer dürfen Ernährungswahl und Notizen nach der Frist ändern. |

Eine übliche strenge Einstellung setzt eine Frist und lässt alle drei Schalter für Änderungen nach der Frist aus. Bei einer flexibleren Einstellung aktivierst du nur Änderungen, die organisatorisch nach Festlegung endgültiger Zahlen noch möglich sind.

## Berechtigungen vor dem Teilen prüfen

Prüfe vor dem Teilen, wer die Veranstaltung öffnen und sich anmelden darf. Prüfe den Zugriff auf Namen, Anwesenheitsdaten, Kontaktdaten und Ernährungsdaten jeweils getrennt. Gib Organisatoren nur die für ihre Aufgabe nötigen Informationen und Aktionen frei. Wer Anwesenheitszeiten anpasst, braucht beispielsweise andere Informationen als jemand, der Mahlzeiten plant.

[Berechtigungen und Freigaben](PERMISSIONS.md#delegate-a-limited-organizer) erklärt die Auswahl und Delegation. Teste die Einladung mit der Profilart, die sie später verwenden soll.

## Die Veranstaltung teilen

Teile die normale Veranstaltungsseite. Bei einer privaten Veranstaltung können Besucher sich anmelden, ein Konto erstellen oder als Gast fortfahren. Ihr aktives Profil muss die Veranstaltung danach öffnen und sich anmelden dürfen.

Vor der Frist ist die normale URL die passende Einladung. Verwende einen Nachmeldelink nur für Personen, die sich nach der Frist anmelden müssen.

## Veranstaltungseigenschaften ändern

1. Öffne die Veranstaltung und **Entitätseinstellungen** in der Kopfzeile.
2. Klappe unter **Allgemein** die Gruppen **Details**, **Datum und Uhrzeit**, **Anmeldung** oder **Ernährungsanforderungen** auf und bearbeite erlaubte Felder.
3. Wähle **Eigenschaften speichern**.

Der Dialog zeigt nur erlaubte Felder und Aktionen. Ein reiner Titelbearbeiter sieht den Titel; ein Verwalter von Ernährungsanforderungen deren Schalter. Diese Einstellungen können auf der normalen Veranstaltungsseite und in der Verwaltungsübersicht verfügbar sein.

**Allgemein** enthält Eigenschaftsgruppen und Kopfzeilenbild. **Zugriff** enthält die Freigaben. **Aktionen** enthält Archivierung und weitere erlaubte Befehle. Ein Reiter erscheint nur, wenn du etwas darin verwenden darfst. Reiterwechsel erhalten Entwürfe; das Öffnen zeigt nicht sofort sämtliche Bedienelemente.

Unter **Datum und Uhrzeit** kannst du über **Zeitzone** Zeitzonennamen suchen oder **Häufige Zeitzonen** öffnen. Jeder Treffer zeigt seine UTC-Abweichung. **Meine Zeitzone verwenden** wählt die Browserzeitzone. Die Auswahl öffnet sich innerhalb des Einstellungsdialogs und besitzt dieselben Funktionen bei der Veranstaltungserstellung.

Das Recht zur Veranstaltungskonfiguration umfasst Daten, Ort, Zeitzone, Anmelderegeln, Frist und Ernährungseinstellungen. Speichere die Veranstaltungseigenschaften getrennt von Freigaben, Bild und Archivierung. Das Speichern lässt die Seite geöffnet und erhält unvollständige Eingaben anderer Abschnitte. Ein fehlgeschlagenes Speichern erhält den Entwurf. Beim Schließen mit ungespeicherten Änderungen entscheidest du, ob du diese verwerfen möchtest; brich das Schließen ab, um weiterzubearbeiten.

Freigaben und Delegation änderst du unter **Entitätseinstellungen** → **Zugriff**. Siehe [Berechtigungen und Freigaben](PERMISSIONS.md#after-creation).

## Die Verwaltungsübersicht öffnen

Wer die Teilnahme anderer Personen koordinieren darf, sieht auf der Veranstaltungsseite **Veranstaltungsverwaltung**.

Die Übersicht bündelt die Koordination von Anmeldungen und die verfügbaren verknüpften Einträge. Teilnehmerdaten, verknüpfte Einträge und Export haben eigene Zugriffsregeln. Wer die Veranstaltung konfigurieren darf, kann unter **Entitätseinstellungen** unter anderem Daten, Ort, Fristen, Kapazität und Ernährungsoptionen ändern.

Für die Kostenverwaltung benötigst du Zugriff auf die Veranstaltung und das Recht, sie zu konfigurieren. Die Kostenverwaltung kann auch auf der normalen Veranstaltungsseite erscheinen. Teilnehmende benötigen Zugriff auf die Veranstaltung und eine gespeicherte Anmeldung für ihr aktives Profil. [Kostenpools und Zahlungen](INVOICE_POOLS.md#organizer-tasks) erklärt den Ablauf für Kosten und Belege.

## Anmeldungen verwalten

### Teilnehmer ansehen und filtern

Öffne **Teilnehmende** auf der Veranstaltungsseite oder in der Verwaltungsübersicht, falls verfügbar. Der Abschnitt kann Folgendes zeigen:

- Anwesenheitszahlen je Veranstaltungstag;
- Ernährungszahlen;
- **Allergie- / Kommentardetails**;
- einen Filter für Namen, E-Mail oder Ernährungsangaben;
- eine Tabelle mit **Name**, **E-Mail**, **Zeitraum**, **Ernährung** und **Aktionen**.

Namen, Daten, Kontaktdaten, Ernährungsinformationen und Aktionen hängen von deiner Freigabe ab. Bei geschützten Informationen fehlen gegebenenfalls einzelne Spalten, Summen oder Filter.

### Eine Anmeldung anpassen oder entfernen

Wer die Teilnahme anderer Personen koordinieren darf, kann die folgenden Aktionen verwenden.

- Öffne über die Datumsaktion **Aufenthaltszeitraum anpassen**, halte beide Daten im Veranstaltungszeitraum und wähle **Zeitraum speichern**.
- Öffne die Löschaktion, prüfe die Auswirkungen und bestätige die Entfernung. Die Teilnehmertabelle kann sie nicht rückgängig machen.

Organisatoren ändern dort An- und Abreise. Teilnehmer bearbeiten ihre Ernährungswahl selbst über **Ihre Anmeldung**.

Das Entfernen einer Anmeldung entfernt auch den veranstaltungsbezogenen Teilnehmerstatus. Dies kann verknüpfte Ressourcen sowie Poolzuordnungen, Einreichungen, Übernahmen und Anteilseinträge betreffen. Lies [Kostenpools und Zahlungen](INVOICE_POOLS.md), bevor du eine Anmeldung mit gemeinsamen Kosten löschst.

## Einen Nachmeldelink erstellen

Melde dich mit einem Benutzerkonto an, das die Teilnahme anderer Personen koordinieren darf. Öffne **Anmeldelinks** in der Verwaltungsübersicht.

1. Wähle **Link erstellen**.
2. Setze **Nutzungen** auf `1` für eine einzelne erfolgreiche Nachmeldung oder eine größere positive ganze Zahl für mehrfache Nutzung.
3. Setze optional **Ablauf (optional, Ortszeit)**. Leer bedeutet kein automatisches Ablaufdatum.
4. Wähle **Erstellen**.
5. Gib den kopierten Link nur der gewünschten Person oder Gruppe.

Die Liste zeigt Token, Erstellungszeit, Ablauf, **Verbleibende Nutzungen** und Status. Am Token erkennst du auch einen alten Link. Der Status zeigt, ob du die verbleibenden Nutzungen noch verwenden kannst. Ein Link kann sein:

- **Aktiv** — verwendbar;
- **Verbraucht** — erlaubte Zahl an Anmeldungen erreicht;
- **Abgelaufen** — Ablaufzeit überschritten;
- **Widerrufen** — durch einen Organisator deaktiviert.

Mit **Kopieren** kopierst du einen aktiven Link erneut. **Widerrufen** beendet seine Verwendbarkeit sofort.

Eine erfolgreiche neue Anmeldung verbraucht eine Nutzung. Die Aktualisierung einer vorhandenen Anmeldung erzeugt keinen zusätzlichen Teilnehmerplatz. Halte diese Links geheim: Ihr Besitz ermöglicht die Fristumgehung für diese Veranstaltung, alle weiteren Anmelderegeln gelten weiterhin.

## Pläne und Listen mit der Veranstaltung verknüpfen

Die Veranstaltungsverwaltung bietet drei verknüpfte Ressourcentypen:

- **Packlisten der Veranstaltung** → **Neue Packliste erstellen**;
- **Aktivitätspläne der Veranstaltung** → **Neuen Aktivitätsplan erstellen**;
- **Fahrerlisten der Veranstaltung** → **Neue Fahrerliste erstellen**.

Diese Aktionen wählen die aktuelle Veranstaltung vor. Dein Profil muss den Eintrag erstellen und die Verknüpfung der Veranstaltung verwalten dürfen.

Du kannst dieselben Ressourcen auch über **Neu** erstellen und im Formular **Veranstaltung zuordnen (optional)** wählen.

Bei bestehenden Plänen oder Listen öffne **Entitätseinstellungen** → **Verknüpfte Veranstaltung**. Wähle ein Ziel oder **Keine Veranstaltung**, prüfe die Zugriffsänderungen und speichere. Dein Profil benötigt Berechtigungen für Verknüpfungen des Plans oder der Liste und der ausgewählten Veranstaltung. Beim Aufheben bleiben der Eintrag, Zuweisungen, Dateien und eigenständige Archivierung erhalten. Wenn du Verknüpfungen verwalten darfst, kannst du sie auch in der Veranstaltungsverwaltung beim jeweiligen Plan oder bei der jeweiligen Liste lösen. Prüfe die Zugriffsänderungen und bestätige anschließend.

Ein Wechsel ändert die Veranstaltung für Teilnehmerzugriff und geerbte Archivierung. Bisher zugeordnete Personen werden nicht automatisch beim Ziel angemeldet. Aktivitätenpläne derselben Veranstaltung prüfen automatisch Zuweisungen und aktive Empfehlungen planübergreifend. Jeder Plan behält seine eigenen Anforderungen; Überschneidungen bleiben für organisatorische Prüfung und Bestätigung sichtbar. Aktivitätenpläne prüfen zusätzlich die Eignung von Empfehlungen neu und entfernen veraltete generierte offene Vorschläge. Siehe [Aktivitätenpläne](ACTIVITY_PLANS.md#link-change-or-remove-an-event).

Unter **Aktivitäten und Listen** erscheinen nur Einträge, die dein Profil öffnen darf. Eine Anmeldung kann eine Freigabe für Teilnehmende wirksam machen. Wenn eine Karte fehlt, prüfe die Freigabe für verknüpfte Einträge und den Zugang zur jeweiligen Liste oder zum Plan.

In der Organisatoransicht bieten verknüpfte Pläne und Listen bei entsprechender Berechtigung **Duplizieren** oder **Löschen** an. Wenn du einen Eintrag in der Teilnehmeransicht unter **Aktivitäten und Listen** siehst, öffne ihn und wähle **Entitätseinstellungen** → **Aktionen**.

Erstelle und teile Umfragen separat. Zu den verknüpften Ressourcen einer Veranstaltung gehören Packlisten, Aktivitätspläne und Fahrerlisten.

### Eine Veranstaltung auswählen

Die Auswahl arbeitet beim Erstellen und unter **Entitätseinstellungen** → **Verknüpfte Veranstaltung** gleich. Sie enthält alle Veranstaltungen, mit denen das aktive Profil verknüpfen darf, einschließlich vergangener, nach Anmeldeschluss liegender und archivierter Veranstaltungen.

1. Suche unter **Veranstaltungen suchen** nach Titel oder Beschreibung.
2. Wähle ein Ergebnis; verwende bei Bedarf die nächste Seite.
3. Schließe bei der Erstellung das Formular ab. Unter **Verknüpfte Veranstaltung** prüfst du die Zugriffsänderungen und speicherst.

Die Auswahl zeigt jeweils eine Seite. Mit nächster und vorheriger Seite blätterst du, während die Auswahl erhalten bleibt. Öffne bei langen Listen die Datums- und Zustandsfilter:

| Filter | Bedeutung |
|---|---|
| **Von** / **Bis** | Veranstaltungen, deren Zeitraum die gewählten Daten überlappt. Jede Grenze darf leer bleiben. |
| **Zeitraum** | Alle, Bevorstehend, Laufend oder Beendet. |
| **Archivierung** | Alle, Aktiv oder Archiviert. |
| **Anmeldeschluss** | Alle, noch nicht abgelaufen/keine Frist oder Abgelaufen. |

Alle Zustandsfilter starten auf Alle. Abgelaufener Anmeldeschluss und Archivierung sind verschiedene Bedingungen; keine verhindert für sich das Verknüpfen. Die Auswahl eines archivierten Ziels zeigt die geerbte Archivierung innerhalb der Auswahl an.

**Filter zurücksetzen** löscht Suche und Filter, ohne die Auswahl zu ändern. **Keine Veranstaltung** hebt die Auswahl ausdrücklich auf. Filtern, Blättern und leere Ergebnisse ändern niemals die gewählte Veranstaltung; die aktuelle Auswahl bleibt sichtbar. **Aktuelle Veranstaltung** kann erscheinen, wenn die Beziehung erhalten bleibt, ihre Details dem aktiven Profil aber nicht zugänglich sind.

Verwende bei Ladefehlern **Erneut versuchen**. Fehlt eine erwartete Veranstaltung weiter, setze Filter zurück und prüfe das Zuweisungsverwaltungsrecht des aktiven Profils für dieses Ziel.

## Die Teilnehmerliste exportieren

Öffne auf der Veranstaltungsseite oder in der Verwaltungsübersicht **Exporte** und wähle **Teilnehmer (PDF)**, falls verfügbar. Dieselbe Aktion findest du unter **Entitätseinstellungen** → **Aktionen**. Dein Profil benötigt das Exportrecht und Zugriff auf die jeweiligen Teilnehmerinformationen. Das PDF enthält die Informationen, die du lesen darfst. Schütze es als Datei mit personenbezogenen Daten und lösche nicht mehr benötigte Kopien.

## Kopfzeilenbild, Duplizieren und Löschen

Wenn du das Kopfzeilenbild verwalten darfst, öffne **Entitätseinstellungen** → **Allgemein** → **Kopfzeilenbild**, wählst über **Bild auswählen** eine Datei und **Hochladen**. Erlaubt sind JPEG, PNG und GIF bis 10 MiB. Zum Entfernen wählst du **Bild entfernen** und bestätigst.

Unter **Aktionen** öffnet **Duplizieren** ein vorausgefülltes Formular für eine neue Veranstaltung. Es verlangt ein vollständiges Konto und die Berechtigung zum Duplizieren. Prüfe die Freigaben im neuen Formular. **Endgültig löschen** ist dem Eigentümer vorbehalten; prüfe vor der Bestätigung alle verknüpften Einträge. Wenn ein verknüpfter Eintrag einem anderen Profil gehört, lass zuerst die Verknüpfung aufheben. Eigentümer können auch in **Deine Übersicht** duplizieren oder löschen.

## Die Veranstaltung archivieren oder wiederherstellen

Wenn du die Archivierung verwalten darfst, öffne **Entitätseinstellungen** → **Aktionen** → **Archivierung**. Wähle **Für alle archivieren** und bestätige. Verknüpfte Pläne und Listen erben den Zustand. Bestehender Zugriff, Anmeldungen, Kostendaten und Dateien bleiben erhalten. **Aktivitäten und Listen** und Kostenbereiche bleiben bei entsprechender Freigabe nutzbar.

Veranstaltungen können nach ihrem einschließlich geltenden Enddatum und der konfigurierten Verzögerung automatisch archiviert werden. **Automatische Archivierung pausieren** hält eine Veranstaltung aktiv. **Für alle wiederherstellen** stellt sie wieder her und pausiert die Automatik, bis **Automatische Archivierung fortsetzen** gewählt wird. Separat archivierte Untereinträge bleiben nach Wiederherstellung ihrer Veranstaltung archiviert.

Archivierte Karten wandern standardmäßig nach **Archiviert und ausgeblendet**. Für die eigene Kartenposition verwendest du **Für mich ausblenden**, **Für mich einblenden** oder **Standardsichtbarkeit verwenden** in [Deine Übersicht](DASHBOARD.md#hide-or-show-an-item-only-for-yourself). Belegaufbewahrung läuft unabhängig weiter; Archivierung löscht weder Belege noch Kopfzeilenbilder.

## Probleme lösen

### Ich sehe das Anmeldeformular nicht

Prüfe:

- Du bist angemeldet oder über den Gasteinstieg eingetreten und hast ein aktives Profil.
- Die Veranstaltung ist nicht voll.
- Dein aktives Profil darf die Veranstaltung öffnen und sich anmelden.
- Nach Ablauf der Frist hast du einen aktiven Nachmeldelink geöffnet.

### Nach der Frist kann ich nicht ändern oder stornieren

Der Organisator steuert Datumsänderung, Ernährungsänderung und Stornierung mit drei getrennten Schaltern. Frage, welche Aktion weiterhin erlaubt ist. Ein Nachmeldelink gilt für neue späte Anmeldungen und ändert nicht die Änderungsregeln bestehender Anmeldungen.

### Ein verknüpfter Plan oder eine Liste fehlt

Prüfe:

- Du verwendest das für die Veranstaltung angemeldete Profil.
- Die Ressource ist dieser Veranstaltung zugeordnet.
- Du darfst verknüpfte Einträge der Veranstaltung sehen und den jeweiligen Plan oder die Liste öffnen.
- Der Organisator hat deine Anmeldung nicht entfernt.

### Ich kann die Verwaltungsübersicht nicht öffnen oder verwenden

Bitte den Eigentümer, das Recht zur Koordination von Anmeldungen und den Zugriff auf die benötigten Informationen oder Aktionen zu prüfen.

Eigenschaften, Bilder, Freigaben und Archivierung können auf der gewöhnlichen Veranstaltungsseite unter **Entitätseinstellungen** ohne Verwaltungszugang verfügbar sein. Fehlt die Schaltfläche oder ein Feld, fehlt dem aktiven Profil das zugehörige Aktionsrecht.

### Teilnehmerinformationen sind für mehr Personen sichtbar als erwartet

Prüfe Namen, Anwesenheitsdaten, Kontaktdaten und Ernährungsdaten getrennt. Wähle unter **Zugriff** die betreffende Zielgruppe oder Person und prüfe das wirksame Recht. Hilfe findest du unter [Berechtigungen und Freigaben](PERMISSIONS.md#troubleshooting).

---

**Zurück zu:** [Benutzerhandbuch](README.md)
