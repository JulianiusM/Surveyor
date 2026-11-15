# Aktivitätspläne
<!--
documentation-metadata
audience: Aktivitätsteilnehmer; Aktivitätsorganisatoren
owner: activity-plan maintainers
status: current
last-verified: 2026-10-28
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: German duration, selected calendar/print windows, read-only requirement pages and explicit saved-move wording reconciled independently with current source and visible labels; prior assignment guidance and stable heading anchors retained. No article figures or new full-article browser verification claimed.
source-anchors: docs/user-guide/en/ACTIVITY_PLANS.md; src/common/locales/de.json; src/frontend/features/activity/; src/frontend/components/entity/EntitySettingsDialog.vue; src/frontend/features/activity/recommendations/ActivityRecommendations.vue; src/frontend/features/activity/recommendations/recommendationDraft.ts; src/common/locales/; src/frontend/components/permissions/CreationPermissions.vue; src/frontend/; src/backend/controller/helpController.ts; src/backend/modules/settings.ts; src/backend/views/activity/export/schedule.pug; src/common/lib/civilDate.ts; src/backend/migrations/1793232000000-AddActivityRecommendationPairing.ts
heading-anchors: 1:activity-plans; 2:choose-your-task; 3:i-am-participating; 3:i-am-organizing; 2:before-you-begin; 2:participate-in-an-activity-plan; 3:find-a-slot; 3:join-a-whole-slot; 3:take-a-named-role; 3:leave-a-slot-or-role; 3:understand-assignment-warnings; 3:use-shared-text-fields; 2:organize-an-activity-plan; 3:create-an-activity-plan; 3:understand-the-tabs; 3:change-plan-properties; 3:link-change-or-remove-an-event; 3:add-and-edit-slots; 4:add-a-slot-after-creation; 4:edit-a-slot; 3:add-named-roles-to-a-slot; 3:manage-role-assignments; 3:review-participants; 3:configure-basic-assignment-rules; 3:change-permissions-and-administrators; 3:export-the-schedule; 2:advanced-requirements-and-assignment-recommendations; 3:set-participant-requirements; 4:understand-which-requirement-wins; 3:check-requirement-coverage; 3:generate-assignment-suggestions; 3:review-generated-suggestions; 3:stage-a-manual-assignment-change; 3:save-and-apply-the-review; 3:advanced-limitations; 2:archive-or-restore-a-plan; 2:troubleshooting; 3:i-see-registration-required; 3:join-or-take-is-unavailable; 3:a-slot-does-not-appear-under-open-slots; 3:i-joined-the-wrong-profile; 3:i-cannot-edit-slots-roles-participants-rules-settings-or-exports; 3:my-changes-in-rules-and-auto-assign-were-lost; 3:auto-generate-is-disabled; 3:requirement-coverage-says-the-configuration-is-incomplete; 3:recommendation-generation-became-stale-or-failed; 3:a-participant-still-needs-shifts-after-generation; 3:an-approved-change-was-not-applied; 2:related-guides
next-review: activity-plan-visible-UI-or-behavior-change
-->

Mit Aktivitätsplänen organisieren Sie zum Beispiel Gruppenaktivitäten, Vorträge oder Aufgaben in einem datierten Ablaufplan. Teilnehmer können einem vollständigen Zeitfenster beitreten oder eine benannte Rolle übernehmen. Organisatoren können Zeitfenster erstellen, Zuweisungen verwalten und den Plan mit einer Veranstaltung verknüpfen.

## Wählen Sie Ihre Aufgabe

### Ich nehme teil

- [Ein Zeitfenster finden](#find-a-slot)
- [Einem Zeitfenster beitreten](#join-a-whole-slot)
- [Eine benannte Rolle übernehmen](#take-a-named-role)
- [Ein Zeitfenster oder eine Rolle verlassen](#leave-a-slot-or-role)
- [Zuweisungswarnungen verstehen](#understand-assignment-warnings)
- [Ein gemeinsames Textfeld bearbeiten](#use-shared-text-fields)

### Ich organisiere

- [Einen Aktivitätsplan erstellen](#create-an-activity-plan)
- [Planeigenschaften ändern](#change-plan-properties)
- [Eine Veranstaltung verknüpfen, ändern oder entfernen](#link-change-or-remove-an-event)
- [Zeitfenster hinzufügen oder bearbeiten](#add-and-edit-slots)
- [Benannte Rollen hinzufügen](#add-named-roles-to-a-slot)
- [Rollenzuweisungen korrigieren](#manage-role-assignments)
- [Teilnehmer prüfen](#review-participants)
- [Grundlegende Zuweisungsregeln festlegen](#configure-basic-assignment-rules)
- [Teilnahmeanforderungen festlegen](#set-participant-requirements)
- [Die Abdeckung der Anforderungen prüfen](#check-requirement-coverage)
- [Zuweisungsvorschläge erzeugen und prüfen](#generate-assignment-suggestions)
- [Manuelle Korrekturen vormerken](#stage-a-manual-assignment-change)
- [Den Ablaufplan exportieren](#export-the-schedule)

## Bevor Sie beginnen

Der Name im Benutzermenü bezeichnet Ihr aktives Profil. Teilnahme, Eigentümerschaft und Zuweisungen gehören zu diesem Profil. Unter [Erste Schritte](GETTING_STARTED.md#understand-accounts-and-profiles) erfahren Sie, wie Sie das Profil wechseln oder einen Gastzugang wiederherstellen.

Ein Plan kann unabhängig sein oder einer Veranstaltung zugeordnet werden. Bei einem verknüpften Plan benötigen Sie normalerweise eine Anmeldung zu dieser Veranstaltung, bevor Sie Zeitfenstern beitreten können. Ein Organisator kann stattdessen **Aktivitäten für Personen ohne Veranstaltungsteilnahme erlauben** aktivieren. Unter Umständen dürfen Sie einen verknüpften Plan ansehen, aber nicht beitreten. Dann zeigt der Ablaufplan **Anmeldung erforderlich** und einen erklärenden Hinweis oberhalb der Filter.

Ihre sichtbaren Aktionen richten sich nach den Freigabeeinstellungen des Plans. [Berechtigungen und Freigaben](PERMISSIONS.md) erklärt Zielgruppenberechtigungen und den Zugriff beauftragter Organisatoren.

## An einem Aktivitätsplan teilnehmen

### Ein Zeitfenster finden

Öffnen Sie den Plan und bleiben Sie auf der Registerkarte **Zeitplan**. Der Ablaufplan ist nach Woche und Tag gegliedert. Jedes Zeitfenster kann Folgendes zeigen:

- Titel, optionale Anfangs- und Endzeit sowie optionale Beschreibung.
- Benannte Rollen, etwa Moderation oder Hilfe.
- Die Anzahl der zugewiesenen Personen im Verhältnis zu **Maximale Teilnehmendenzahl**.
- Einen Statuspunkt: **Überbucht**, **Noch keine Zuweisungen** oder **OK**.
- Teilnehmernamen, wenn Sie sie sehen dürfen.

Verwenden Sie die Filter des Ablaufplans:

- **Alle Aktivitäten** zeigt alle Zeitfenster im angezeigten Datumsbereich.
- **Meine Aktivitäten** zeigt Zeitfenster, die Ihrem aktiven Profil zugewiesen sind.
- **Offene Aktivitäten** zeigt Zeitfenster mit verbleibender regulärer Kapazität. Volle Zeitfenster erscheinen hier auch dann nicht, wenn der Organisator eine Teilnahme über die Kapazität hinaus erlaubt.

Die Zusammenfassung oberhalb des Kalenders zeigt **Teilnehmende**, **Aktivitäten:**, offene und unbesetzte Zeitfenster. Ein unbesetztes Zeitfenster hat derzeit keine Teilnehmer; es ist deshalb nicht unbedingt gesperrt.

Ein vorhandener Plan oberhalb der aktuellen Höchstdauer der Website zeigt jeweils höchstens 42 Tage. Geben Sie **Beginn des Zeitraums** ein und wählen Sie **Zeitraum anzeigen**, oder verwenden Sie **Vorheriger Zeitraum** und **Nächster Zeitraum**. Prüfen Sie die angezeigten Daten vor dem Beitreten oder Bearbeiten. Aktivitätsfilter, Zuweisungszahlen und Aktivitätssummen beziehen sich auf diesen Zeitraum; gespeicherte Zuweisungen außerhalb bleiben erhalten. Speichern oder verwerfen Sie eine offene direkte Zeitfensterbearbeitung vor dem Zeitraumwechsel. Entwürfe gemeinsamer Textfelder bleiben verfügbar.

Bei vorgeschriebener Teilnahme zeigt eine Nachricht oberhalb der Filter Ihren Fortschritt, beispielsweise **Du nimmst an 1 von 2 erforderlichen Aktivitäten teil. Noch erforderlich: 1.** Im freien Modus gibt es keine Mindestanzahl. Oberhalb der Höchstdauer wird der Anforderungsfortschritt nicht angezeigt; erlaubten Zeitfenstern können Sie weiterhin beitreten und sie verlassen.

### Einem vollständigen Zeitfenster beitreten

Verwenden Sie **Mitmachen**, wenn Sie am Zeitfenster teilnehmen möchten, ohne eine bestimmte benannte Position auszuwählen.

1. Suchen Sie das Zeitfenster unter **Zeitplan**.
2. Prüfen Sie Zeit, Beschreibung, Kapazität und gegebenenfalls benannte Rollen.
3. Wählen Sie **Mitmachen**.
4. Lesen Sie angezeigte **Zuweisungswarnungen**.
5. Wählen Sie **Trotzdem fortfahren** nur, wenn Sie alle Warnungen verstanden haben und akzeptieren.

Ihr aktives Profil wird dem Zeitfenster hinzugefügt, und die Aktion wechselt zu **Verlassen**.

Ist ein Zeitfenster voll, ersetzt **Voll** die normale Aktion. Hat der Organisator Zuweisungen über die Kapazität hinaus aktiviert, erscheint stattdessen **Voll — trotzdem teilnehmen**. Vor der Zuweisung müssen Sie dabei immer die Kapazitätswarnung bestätigen.

### Eine benannte Rolle übernehmen

Eine benannte Rolle ist eine Position innerhalb eines Zeitfensters. Jede angezeigte Rolle kann von einem zugewiesenen Teilnehmer besetzt werden.

1. Suchen Sie die Rolle unter dem Zeitfenster.
2. Wählen Sie neben der Rolle **Übernehmen**.
3. Lesen und bestätigen Sie gegebenenfalls **Zuweisungswarnungen**.

Wenn Sie noch nicht zugewiesen waren, treten Sie mit der Rollenübernahme auch dem Zeitfenster bei. Die Rolle zeigt danach Ihr Profil und bietet Ihnen **Verlassen** an.

Eine benannte Rolle erhöht die Gesamtkapazität des Zeitfensters nicht. Der Organisator legt diese über **Maximale Teilnehmendenzahl** und die verfügbaren Positionen über **Rollen für diese Aktivität** fest.

### Ein Zeitfenster oder eine Rolle verlassen

Es gibt zwei unterschiedliche Aktionen **Verlassen**:

- **Verlassen** im Fußbereich des Zeitfensters entfernt Ihre vollständige Zuweisung einschließlich aller dort übernommenen benannten Rollen.
- **Verlassen** neben einer benannten Rolle gibt nur diese Rolle frei. War die Rolle der einzige Grund für Ihre Zuweisung, wird auch die Zeitfensterzuweisung entfernt. Waren Sie dem Zeitfenster separat beigetreten, bleiben Sie ohne diese Rolle zugewiesen.

Nach dem unter **Verbindliche Frist** gesetzten Zeitpunkt können Teilnehmer Zeitfenstern und Rollen nicht mehr selbst beitreten oder sie verlassen. Ein Organisator mit Berechtigung zur Zuweisungsverwaltung kann weiterhin notwendige Korrekturen vornehmen.

### Zuweisungswarnungen verstehen

Surveyor kann vor einem Beitritt oder einer Rollenübernahme warnen. Der Dialog **Zuweisungswarnungen** kann unter anderem auf Folgendes hinweisen:

- Das Zeitfenster liegt außerhalb Ihrer Anwesenheitstage bei der Veranstaltung oder des erlaubten Ankunfts- beziehungsweise Abreisezeitraums.
- Es überschneidet sich mit einer Ihrer Zuweisungen oder einem aktiven Vorschlag, auch in anderen Aktivitätsplänen derselben Veranstaltung.
- Sie würden über die Kapazität des Zeitfensters hinaus beitreten.

Pläne derselben Veranstaltung werden automatisch gemeinsam geprüft. Jeder Plan behält seine eigenen Anforderungen und Fortschrittswerte. Wenn Sie Einzelheiten des anderen Plans nicht sehen dürfen, kann die Warnung allgemein formuliert sein. Die Prüfung setzt vollständige, überlappende Zeitintervalle am selben Tag voraus. Zeitfenster, die sich nur an ihren Endpunkten berühren, überschneiden sich nicht.

Wählen Sie **Abbrechen**, um bestehende Zuweisungen unverändert zu lassen. Besprechen Sie einen Konflikt mit dem Organisator, bevor Sie bei beabsichtigter Überschneidung **Trotzdem fortfahren** wählen. Ändern sich die betroffenen Zuweisungen während des geöffneten Dialogs, müssen Sie die aktualisierte Warnung erneut prüfen und bestätigen. Eine Warnung ist kein Fehler: Eine Bindungsfrist, eine erforderliche Veranstaltungsanmeldung oder deaktivierte Überbelegung können die Aktion vollständig blockieren.

### Gemeinsame Textfelder verwenden

**Gemeinsame Textfelder** stehen oberhalb der Registerkarten. Organisatoren können darin Hinweise für den gesamten Plan hinterlegen, etwa Treffpunkte, Ausrüstungsangaben oder kurzfristige Anweisungen. Der **Text** jedes Feldes darf bis zu 16.000 Zeichen enthalten.

Wenn eine Stiftschaltfläche verfügbar ist:

1. Wählen Sie den Stift oder doppelklicken Sie auf den Feldtext.
2. Bearbeiten Sie **Text**.
3. Wählen Sie **Speichern**.

Ein Benutzer mit Berechtigung zur Regelverwaltung kann außerdem **Textfeld hinzufügen** wählen, **Titel** und **Text** eingeben und das Feld später umbenennen oder löschen. Der Text wird gemeinsam bearbeitet. Tragen Sie dort deshalb keine Geheimnisse oder Informationen ein, die die Betrachter des Plans nicht bearbeiten dürfen sollen.

## Einen Aktivitätsplan organisieren

### Einen Aktivitätsplan erstellen

Das Erstellen setzt ein angemeldetes vollständiges Benutzerkonto voraus. Das aktive Profil wird Eigentümer. Gäste können an einem freigegebenen Plan teilnehmen, aber keinen erstellen.

1. Öffnen Sie **Neu** in der oberen Navigation.
2. Wählen Sie unter **Planen & entscheiden** den Eintrag **Aktivitätsplan**.
3. Füllen Sie die Planfelder aus:
   - **Titel \*** — der Name des Plans.
   - **Startdatum \*** und **Enddatum \*** — der vollständige Kalenderzeitraum. Geben Sie nur das Anfangsdatum ein, verwendet Surveyor es zunächst auch als Enddatum. Das Enddatum darf nicht vor dem Anfangsdatum liegen.
   - **Beschreibung (optional)** — bis zu 16.000 Zeichen.
   - **Kopfbild (optional)** — JPEG, PNG oder GIF, bis 10 MiB.
   - **Veranstaltung zuordnen (optional)** — verbindet Anmeldung, Anwesenheit, Teilnehmer und erweiterte Zuweisungsfunktionen mit einer Veranstaltung.
4. Öffnen Sie **Gruppenberechtigungen** und prüfen Sie, wer den Plan ansehen, teilnehmen, bearbeiten, verwalten oder exportieren darf. Siehe [Berechtigungen und Freigaben](PERMISSIONS.md).
5. Fügen Sie nach Auswahl des Datumsbereichs mindestens ein anfängliches Zeitfenster im Kalender hinzu:
   - Wählen Sie beim richtigen Tag **+ Aktivität**.
   - Geben Sie den **Titel** ein.
   - Geben Sie optional **Beschreibung**, **Startzeit** und **Endzeit** ein.
   - Setzen Sie **Maximale Teilnehmendenzahl** auf eine ganze Zahl von mindestens 1.
6. Wählen Sie **Plan erstellen**.

Der Datumsbereich muss die bei den Datumsfeldern angezeigte Höchstdauer einhalten. Anfangs- und Endtag zählen mit; standardmäßig sind es höchstens 366 Tage. Der Betreiber kann diese Grenze ändern. Auch das Duplizieren erstellt einen neuen Plan und muss die aktuelle Grenze einhalten.

Jedes Zeitfenster muss innerhalb des Datumsbereichs des Plans liegen. Sind beide Uhrzeiten gesetzt, muss die Endzeit nach der Anfangszeit liegen.

Anfängliche Zeitfenster haben noch keine benannten Rollen. Fügen Sie diese nach dem Erstellen im Zeitfenstereditor hinzu.

### Die Registerkarten verstehen

Registerkarten erscheinen nur, wenn sie für den Plan und Ihren Zugriff zutreffen:

| Registerkarte | Zweck | Wann sie erscheint |
|---|---|---|
| **Zeitplan** | Zeitfenster ansehen, beitreten oder verlassen sowie Zeitfenster verwalten. | Immer. |
| **Teilnehmende** | Angaben zu Zuweisungen, Anforderungen, Anwesenheit und Rollen prüfen. | Wenn Teilnehmerdaten vorliegen und Sie **Zugriff auf Teilnehmer** haben. |
| **Regeln & automatische Zuweisung** | Veranstaltungsbezogene Zuweisungsregeln festlegen und mit entsprechender Berechtigung Zuweisungsvorschläge bearbeiten. | Bei einem verknüpften Plan für Organisatoren mit Regel- oder Zuweisungsverwaltung. |

Die Planbeschreibung steht oberhalb von **Gemeinsame Textfelder**. Zum Ändern öffnen Sie **Entitätseinstellungen** im Kopf. Der Dialog zeigt ausschließlich die für Ihr aktives Profil verfügbaren Einstellungen und Aktionen.

### Planeigenschaften ändern

1. Öffnen Sie den Plan und wählen Sie **Entitätseinstellungen**.
2. Öffnen Sie unter **Allgemein** den Bereich **Details** für **Titel** und **Beschreibung** oder **Datum und Uhrzeit** für **Startdatum** und **Enddatum**. Es erscheinen nur erlaubte Felder.
3. Wählen Sie **Eigenschaften speichern**.

Titel, Beschreibung und Datumswerte haben getrennte Bearbeitungsrechte. Der Datumsbereich muss weiterhin alle vorhandenen Zeitfenster einschließen. Eine Datumsänderung verschiebt oder entfernt keine Zeitfenster oder Zuweisungen. Zeitfensterbearbeitung und **Regeln & automatische Zuweisung** bleiben separate Aufgaben.

Eine Erhöhung der Tagesanzahl muss die aktuelle Höchstdauer der Website einhalten. Ein älterer längerer Plan darf seine Tagesanzahl beibehalten oder verringern, ohne die Grenze sofort erreichen zu müssen. Beim Verkürzen bleiben gespeicherte Anforderungen für längere Aufenthalte erhalten; bei einer späteren erlaubten Verlängerung werden passende Werte wieder berücksichtigt.

Jeder Abschnitt speichert separat. Das Speichern lässt die Seite geöffnet und erhält unvollständige Eingaben anderer Abschnitte. Ein fehlgeschlagenes Speichern erhält den Entwurf. Beim Schließen mit ungespeicherten Änderungen entscheiden Sie, ob Sie diese verwerfen möchten; brechen Sie das Schließen ab, um weiterzubearbeiten.

Öffnen Sie unter **Allgemein** den Bereich **Kopfzeilenbild**, wählen Sie **Bild auswählen** und dann **Hochladen**, um ein JPEG-, PNG- oder GIF-Bild bis 10 MiB hinzuzufügen oder zu ersetzen. **Bild entfernen** löscht das aktuelle Bild nach Bestätigung. Unter **Aktionen** öffnet **Duplizieren** das Erstellungsformular für einen neuen Plan. **Endgültig löschen** ist nur für den Eigentümer verfügbar und entfernt nach Bestätigung den Plan samt Inhalt. Archivieren Sie, wenn der Plan verfügbar bleiben soll.

### Eine Veranstaltung verknüpfen, ändern oder entfernen

Verwenden Sie beim Erstellen **Veranstaltung zuordnen (optional)**. Für einen vorhandenen Plan:

1. Öffnen Sie **Entitätseinstellungen** → **Verknüpfte Veranstaltung**.
2. Suchen und wählen Sie eine Veranstaltung, oder wählen Sie **Keine Veranstaltung** für einen eigenständigen Plan.
3. Prüfen Sie die Auswirkungen auf Zugang und Archivierung, wählen Sie **Veranstaltungsverknüpfung speichern** und bestätigen Sie.

Eine Änderung erfordert **Metadaten bearbeiten** auf dem Plan. Die Auswahl einer Veranstaltung verlangt zusätzlich **Zuweisungen verwalten** auf dieser Veranstaltung. Vergangene Veranstaltungen, solche mit abgelaufener Anmeldefrist und archivierte Veranstaltungen sind bei entsprechender Berechtigung auswählbar. [Eine Veranstaltung auswählen](EVENTS.md#choose-an-event) erklärt die gemeinsame Suche und ihre Filter.

Aktivitätspläne derselben Veranstaltung teilen automatisch ihre Überschneidungsprüfungen. Das Verknüpfen, Ändern oder Entfernen der Veranstaltung ändert sofort, welche Pläne gemeinsam geprüft werden. Archivierte oder persönlich ausgeblendete Pläne tragen weiterhin ihre gespeicherten Verpflichtungen bei.

Der Plan behält Zeitfenster, Rollen, Zuweisungen, Regeln, Bilder und seinen direkten Archivzustand. Von der Veranstaltung abgeleiteter Zugang und Teilnehmerberechtigungen folgen der neuen Veranstaltung. Prüfen Sie deshalb vor dem Wechsel die Zugangsregeln. Vorhandene Zuweisungen melden Personen nicht automatisch zur Zielveranstaltung an.

Erzeugte ausstehende Vorschläge aus dem alten Kontext werden entfernt. Manuelle Entwürfe und geprüfte Historie bleiben erhalten; geprüfte Änderungen werden vor der Anwendung gegen die neue Teilnehmerberechtigung geprüft. Kontrollieren Sie Anforderungen und erzeugen Sie neue Vorschläge für die neue Veranstaltung. Beim Aufheben der Verknüpfung sind veranstaltungsabhängige Werkzeuge nicht mehr verfügbar, und es gilt wieder die eigene automatische Archivierung des Plans. Ein bereits beendeter Plan kann dadurch zur Archivierung anstehen. Eine archivierte Zielveranstaltung fügt geerbte Archivierung hinzu. Ein unabhängig archivierter Plan bleibt beim Aufheben der Verknüpfung archiviert.

### Zeitfenster hinzufügen und bearbeiten

#### Nach dem Erstellen ein Zeitfenster hinzufügen

1. Öffnen Sie **Zeitplan**.
2. Wählen Sie beim gewünschten Datum **+ Aktivität**.
3. Füllen Sie unter **Aktivität erstellen** Folgendes aus:
   - **Titel**.
   - **Startzeit** und **Endzeit**, wenn das Zeitfenster feste Uhrzeiten hat.
   - **Maximale Teilnehmendenzahl**, mindestens 1.
   - **Beschreibung**, wenn Teilnehmer weitere Angaben benötigen.
   - **Rollen für diese Aktivität**, wenn benannte Positionen benötigt werden.
4. Wählen Sie **Speichern**.

#### Ein Zeitfenster bearbeiten

Wählen Sie den Stift am Zeitfenster, um **Aktivität bearbeiten** zu öffnen. Ändern Sie dieselben Felder und wählen Sie **Speichern**. Abhängig von Ihren Elementberechtigungen können Sie Titel oder Beschreibung auch zur schnellen Bearbeitung doppelklicken.

Wenn **Aktivitäten zum Sortieren ziehen.** angezeigt wird, können Sie Zeitfenster innerhalb eines Tages durch Ziehen neu sortieren. Mit der Papierkorbschaltfläche löschen Sie ein Zeitfenster. Dabei werden auch dessen Zuweisungen entfernt; prüfen Sie vorher die betroffenen Teilnehmer.

### Benannte Rollen zu einem Zeitfenster hinzufügen

Unter **Aktivität erstellen** oder **Aktivität bearbeiten**:

1. Wählen Sie das Suchfeld **Rollen für diese Aktivität**.
2. Tippen Sie, um eine vorhandene Rolle des Plans zu finden.
3. Wählen Sie den Rollenvorschlag. Bei entsprechender Berechtigung können Sie mit **Neue Rolle „…“ erstellen** einen neuen Rollennamen hinzufügen.
4. Wiederholen Sie dies für jede unterschiedliche benötigte Position dieses Zeitfensters.
5. Entfernen Sie vor dem Speichern nicht benötigte Rollenmarkierungen.
6. Wählen Sie **Speichern**.

Der Rolleneditor enthält nur Rollennamen. Es gibt keine Felder für Fähigkeiten, Qualifikationen oder Stückzahlen je Rolle. Jede ausgewählte Rolle steht für genau eine benannte Position im Zeitfenster. Die Gesamtkapazität bestimmen Sie mit **Maximale Teilnehmendenzahl**.

Verwenden Sie eindeutige Rollennamen, aus denen Teilnehmer ihre Aufgabe erkennen. Qualifikationen, Vorbereitung oder benötigte Ausrüstung gehören in **Beschreibung** des Zeitfensters oder in ein gemeinsames Textfeld.

### Rollenzuweisungen verwalten

Mit **Rollenzuweisungen verwalten** kann ein Organisator korrigieren, wer eine benannte Position hält, ohne die gesamte Zeitfensterzuweisung zu ändern.

1. Stellen Sie sicher, dass der Teilnehmer dem Zeitfenster bereits zugewiesen ist. Verwenden Sie gegebenenfalls zuerst den normalen Beitritt oder eine Zuweisungsfunktion für Organisatoren.
2. Wählen Sie am Zeitfenster **Rollenzuweisungen verwalten**.
3. Wählen Sie für jede **Rolle** eine **Person**, oder lassen Sie die Position mit **-- Keine --** offen.
4. Wählen Sie **Änderungen speichern**.

Die Auswahllisten enthalten nur aktuell diesem Zeitfenster zugewiesene Teilnehmer. Um jemanden vollständig aus dem Zeitfenster zu entfernen, verwenden Sie die Entfernen-Funktion neben seinem Namen, statt nur seine benannte Rolle zu leeren.

### Teilnehmer prüfen

Öffnen Sie **Teilnehmende**, um eine Zeile je relevantem Profil zu sehen. Verknüpfte Pläne können angemeldete Veranstaltungsteilnehmer ohne bisherige Zuweisung einschließen. Eigenständige Pläne können Profile einschließen, die einem Zeitfenster beigetreten sind.

Verwenden Sie **Person suchen…** oder die Filter:

- **Alle**
- **Zugewiesen**
- **Nicht zugewiesen**
- **Nicht begonnen**
- **Benötigt Aktivitäten**
- **Vollständig**
- **Kein Minimum**

Die Spalten zeigen **Person**, **Zuweisungen**, **Anforderung**, **Anwesenheit** und **Rollen**. Im freien Modus steht in der Anforderungsspalte **Kein Minimum**. Im Pflichtmodus zeigt sie den Fortschritt zur aktuellen Mindestanforderung des Teilnehmers.

Bei einem Plan oberhalb der Höchstdauer beziehen sich Zuweisungszahlen und Rollen auf den ausgewählten Kalenderzeitraum. **Anforderung** zeigt einen Strich; Fortschrittsfilter stehen erst wieder zur Verfügung, wenn der Plan die Grenze einhält. Die Teilnehmeransicht bleibt verfügbar.

Anwesenheits- und Anforderungsangaben sind vor allem bei einem einer Veranstaltung zugeordneten Plan sinnvoll. Behandeln Sie diese Ansicht als Teilnehmerinformationen und geben Sie **Zugriff auf Teilnehmer** nur Personen, die sie sehen sollen.

### Grundlegende Zuweisungsregeln festlegen

Bei einem verknüpften Plan können berechtigte Organisatoren **Regeln & automatische Zuweisung** öffnen. Die folgenden Einstellungen betreffen unmittelbar die tägliche Teilnahme:

- **Zuweisungsmodus** — **Frei** bedeutet keine Mindestanzahl an Zeitfenstern; **Erforderlich** aktiviert Teilnahmeanforderungen.
- **Verbindliche Frist** — nach diesem Zeitpunkt können Teilnehmer nicht mehr selbst beitreten oder verlassen.
- **Zuweisungen über die Kapazität hinaus erlauben** — stellt für die allgemeine Zeitfensterteilnahme **Voll — trotzdem teilnehmen** und die Kapazitätswarnung bereit.
- **Aktivitäten für Personen ohne Veranstaltungsteilnahme erlauben** — lässt Profile mit Planzugang ohne Veranstaltungsanmeldung beitreten.
- **Aktivitäten am Abend des Anreisetags erlauben** und **Aktivitäten am Morgen des Abreisetags erlauben** — erlauben gegebenenfalls diese Ausnahmen an Ankunfts- und Abreisegrenzen.

Wählen Sie vor dem Verlassen der Registerkarte **Einstellungen speichern** oder **Anforderungseinstellungen speichern**. Für einen Pflichtteilnahmeplan fahren Sie mit [Teilnahmeanforderungen festlegen](#set-participant-requirements), [Abdeckung prüfen](#check-requirement-coverage) und [Zuweisungsvorschläge erzeugen](#generate-assignment-suggestions) fort.

### Berechtigungen und Administratoren ändern

Öffnen Sie **Entitätseinstellungen** und wählen Sie **Zugriff**, um **Gruppenberechtigungen** und beauftragte Administratoren zu bearbeiten. Dieser Bereich erscheint nur mit **Berechtigungen verwalten**. Die Zuweisungsregeln des Plans bleiben unter **Regeln & automatische Zuweisung**.

Der Eigentümer behält immer vollständigen Zugriff. Ein beauftragter Organisator benötigt die konkreten Rechte für seine Aufgaben. Ein Eintrag als Administrator gewährt nicht automatisch jede Fähigkeit. Siehe [Berechtigungen und Freigaben](PERMISSIONS.md#delegate-a-limited-organizer).

### Den Ablaufplan exportieren

Mit **Daten exportieren**:

1. Öffnen Sie **Entitätseinstellungen**.
2. Wählen Sie **Zeitplan exportieren**.
3. Eine druckfreundliche Seite öffnet sich in einer neuen Browserregisterkarte.
4. Wählen Sie **Print**, um sie zu drucken oder über den Druckdialog des Browsers als PDF zu speichern.

Der Export enthält Titel und Datumsbereich des Plans, gegebenenfalls verknüpfte Veranstaltung und Zeitzone, Summenzähler, Planbeschreibung, gemeinsame Notizen, Zeitfenster, Uhrzeiten, Beschreibungen, zugewiesene Teilnehmer und benannte Rollen. Er bildet die Daten zum Erstellungszeitpunkt ab. Erstellen Sie nach geänderten Zuweisungen einen neuen Export.

Bei einem vorhandenen Plan oberhalb der Höchstdauer enthält jeder Export höchstens 42 Tage und nennt die **Shown dates**. Die Druckseite verwendet englische Beschriftungen: Wählen Sie die Daten vor dem Drucken über **Window start** und **Show window** oder **Previous window** und **Next window**. **Zeitplan exportieren** neben den Zeitraumsteuerelementen öffnet den gerade angezeigten Zeitraum; die Aktion in **Entitätseinstellungen** beginnt mit dem ersten Zeitraum des Plans. Drucken Sie jeden benötigten Zeitraum separat.

Teilnehmernamen und Zuweisungen können personenbezogene Informationen sein. Teilen Sie exportierte Kopien nur mit den vorgesehenen Empfängern und löschen Sie veraltete Kopien entsprechend den Regeln Ihrer Organisation.

## Fortgeschritten: Anforderungen und Zuweisungsvorschläge

Der erweiterte Ablauf ist nur für einen einer Veranstaltung zugeordneten Aktivitätsplan verfügbar. Unter **Regeln & automatische Zuweisung** ist er in drei sichtbare Schritte gegliedert:

1. **Regeln und Vorgaben festlegen**.
2. **Abdeckung prüfen**.
3. **Vorschläge erstellen und anwenden**.

Ein beauftragter Organisator benötigt **Anforderungen verwalten** für die ersten beiden und **Zuweisungen verwalten** für den dritten Schritt. Geben Sie zusätzlich **Zugriff auf Teilnehmer**, wenn diese Person Teilnehmernamen und detaillierten Teilnehmerstatus sehen muss. Diese Berechtigungen addieren sich; siehe [Berechtigungen und Freigaben](PERMISSIONS.md).

Schließen Sie vor automatischen Vorschlägen die Veranstaltungsanmeldungen und Anwesenheitsdaten ab, fügen Sie Zeitfenster und Kapazitäten hinzu, setzen Sie verlässliche Uhrzeiten und ergänzen Sie benannte Rollen. Die automatische Erzeugung verwendet den gespeicherten Plan und die gespeicherten Anforderungen, keine ungespeicherten Entwurfswerte.

### Teilnahmeanforderungen festlegen

Öffnen Sie **Regeln & automatische Zuweisung** und verwenden Sie **Schritt 1 — Regeln und Vorgaben festlegen**. Die Karte **Anforderungseinstellungen** enthält gespeicherten Zuweisungsmodus, Frist, Ausnahmen an Anwesenheitsgrenzen und Anforderungstabellen.

Überschreitet der Plan die aktuelle Höchstdauer der Website, zeigt die Karte gespeicherte Werte schreibgeschützt auf Seiten mit höchstens 100 Zeilen. Wählen Sie **Anforderungen nach Aufenthaltsdauer**, **Rollenanforderungen** oder **Persönliche Ausnahmen** und blättern Sie mit **Vorherige Seite** und **Nächste Seite**. Anforderungsbearbeitung, **Berechnen**, Abdeckungsprüfung und **Automatisch erstellen** sind nicht verfügbar. Verkürzen Sie den Plan auf die erlaubte Dauer, um diese Funktionen wieder zu nutzen; alle gespeicherten Zeitfenster müssen weiterhin innerhalb seiner Daten liegen. Gespeicherte Anforderungswerte bleiben erhalten. Normale Teilnahme und manuelle Zuweisungsprüfung bleiben verfügbar.

1. Wählen Sie unter **Zuweisungsmodus** den Wert **Erforderlich**. **Frei** lässt die Teilnahme freiwillig, zeigt **Kein Minimum** und deaktiviert **Automatisch erstellen**.
2. Setzen Sie **Verbindliche Frist**, wenn Teilnehmer ihre eigenen Zuweisungen ab einem Zeitpunkt nicht mehr ändern sollen.
3. Prüfen Sie die Schalter für Überbelegung, Nichtteilnehmer und Ausnahmen an Ankunfts- und Abreisegrenzen.
4. Erstellen Sie die Tabelle **Anforderungen nach Aufenthaltsdauer**:
   - Geben Sie unter **Grundanforderung an Aktivitäten** eine nicht negative ganze Zahl ein.
   - Wählen Sie unter **Rundungsmodus** **Aufrunden**, **Runden** oder **Abrunden**. Bei **Keine** verwendet **Berechnen** Aufrundung.
   - Wählen Sie **Berechnen**, um für jede mögliche Anzahl von Anwesenheitstagen einen proportionalen Entwurf einzutragen.
   - Passen Sie Zeilen an, die eine andere genaue Anzahl erforderlicher Aktivitäten verwenden sollen.
5. Geben Sie unter **Rollenanforderungen** für Rollen, die das normale aufenthaltsbezogene Ziel ändern sollen, ein genaues Teilnahmeziel für den gesamten Teilnehmer ein.
6. Wählen Sie unter **Persönliche Ausnahmen** **Ausnahme hinzufügen**, wenn ein angemeldeter Veranstaltungsteilnehmer ein anderes Ziel benötigt. Wählen Sie den Teilnehmer, beschränken Sie die Ausnahme optional auf eine derzeit von ihm gehaltene Rolle und geben Sie die genaue Anzahl erforderlicher Aktivitäten ein.
7. Wählen Sie **Anforderungseinstellungen speichern**. **Berechnen** und die laufende Vorschau speichern den Entwurf nicht.

Der Pflichtmodus benötigt für jede Aufenthaltsdauer von einem Tag bis zur gesamten Planlänge eine gespeicherte nicht negative ganze Zahl. Überschneidet sich die Veranstaltungsanwesenheit eines Teilnehmers nicht mit dem Plan, erhält er ein Ziel von null.

#### Welche Anforderung Vorrang hat

Surveyor bestimmt für jeden Teilnehmer ein gesamtes Teilnahmeziel. Es gilt die erste zutreffende Quelle in dieser Reihenfolge:

| Priorität | Quelle |
|---:|---|
| 1 | Eine rollenspezifische Teilnehmerausnahme für eine aktuell gehaltene Rolle. Treffen mehrere zu, gilt die niedrigste geforderte Anzahl an Aktivitäten. |
| 2 | Eine teilnehmerweite Ausnahme ohne Rolle. |
| 3 | Der niedrigste passende Wert unter **Rollenanforderungen** für eine aktuell gehaltene Rolle. |
| 4 | Der genaue gespeicherte Wert unter **Anforderungen nach Aufenthaltsdauer** für die Anwesenheitsdauer des Teilnehmers. |

Null ist ein gültiges Ziel und führt nicht zur nächsten Quelle. Rollenanforderungen und Ausnahmen setzen das vollständige Teilnehmerziel. Sie werden weder zum Aufenthaltsziel addiert noch mit der Anzahl passender Rollen multipliziert.

**Neu laden** stellt die zuletzt gespeicherte Konfiguration wieder her. Beim Neuladen oder Verlassen der Seite fragt Surveyor nach, bevor es einen ungespeicherten Anforderungsentwurf verwirft.

### Die Abdeckung der Anforderungen prüfen

**Schritt 2 — Abdeckung prüfen** aktualisiert sich während der Bearbeitung von Schritt 1, noch vor dem Speichern. Die Statuskarte kennzeichnet die Vorschau als **Gespeichert** oder **Ungespeicherte Änderungen** und vergleicht **Erforderliche Aktivitäten** mit der gesamten **Aktivitätskapazität**.

Die wichtigsten Zustände bedeuten:

| Status | Bedeutung |
|---|---|
| **Freier Zuweisungsmodus** | Die Abdeckungsprüfung für Pflichtteilnahme ist inaktiv. |
| **Genaue Abdeckung** | Die Summe der Teilnehmerziele entspricht der gesamten Kapazität. |
| **Um _N_ über der Aktivitätskapazität** | Anforderungen überschreiten die normale Kapazität, Überbelegung ist jedoch erlaubt. Das ist zulässig, eine genaue Abdeckung bleibt vorzuziehen. |
| **Um _N_ unter der Aktivitätskapazität** | Bei erlaubter Überbelegung bleibt Kapazität durch Anforderungen ungedeckt. Erhöhen Sie Anforderungen, wenn jeder Platz abgedeckt sein soll. |
| **Feste Aktivitätskapazität um _N_ überschritten** | Anforderungen überschreiten die Kapazität, während Überbelegung deaktiviert ist. Senken Sie Anforderungen oder fügen Sie Kapazität hinzu. |
| **Um _N_ unter der festen Aktivitätskapazität** | Ein Teil der Kapazität bleibt außerhalb der Teilnehmerziele. Das ist zulässig, bedeutet aber, dass nicht jeder Platz verpflichtend ist. |
| **Ungültige oder unvollständige Anforderungen** | Eine erforderliche Aufenthaltszeile oder ein anderer Wert fehlt oder ist ungültig. Korrigieren Sie dies vor der Vorschlagserzeugung. |
| **Rollenmengen überschreiten die Aktivitätskapazität** | Die eingerichteten benannten Rollen passen nicht in die Kapazität eines oder mehrerer Zeitfenster. Erhöhen Sie die Kapazität oder reduzieren Sie die betroffenen Rollen. |

Bei offenen benannten Rollen kann die Karte außerdem **Berücksichtigte offene Rollen** oder **Nicht besetzbare offene Rollen** anzeigen. Das ist nur eine Abdeckungsschätzung. Zur Bewertung der Summen kann Surveyor einen ansonsten nicht zugewiesenen Teilnehmer hypothetisch einer offenen Rolle zuordnen. Dadurch wird weder diese Rolle besetzt noch der Ablaufplan geändert.

Die Abdeckung vergleicht die Zahl erforderlicher Aktivitäten mit den verfügbaren Plätzen. Sie garantiert nicht, dass sich alle Personen zuweisen lassen. Auch bei passenden Summen können wegen Anwesenheitsdaten, überschneidender Zeitfenster, benannter Rollen oder abgelehnter Vorschläge Anforderungen offenbleiben. Prüfen Sie den vorgeschlagenen Zeitplan vor dem Anwenden.

### Zuweisungsvorschläge erzeugen

Nach dem Speichern einer vollständigen Konfiguration im Pflichtmodus verwenden Sie **Zuweisungsvorschläge**:

1. Öffnen Sie **Schritt 3 — Vorschläge erstellen und anwenden**.
2. Wählen Sie **Automatisch erstellen**.
3. Lassen Sie die Seite geöffnet, während **Vorschläge werden erstellt...** und **Vorschläge werden berechnet...** angezeigt werden.
4. Ändert sich der Plan während der Berechnung, erzeugen Sie Vorschläge erneut aus dem neuen Zustand.
5. Prüfen Sie vor dem Speichern jede vorgeschlagene Zeile im Ablaufplan.

Automatische Vorschläge berücksichtigen Teilnahmeanforderungen, Veranstaltungsanwesenheit, Ankunfts- und Abreiseschalter, vorhandene Zuweisungen, aktive Vorschläge der Aktivitätspläne dieser Veranstaltung, zeitliche Überschneidungen, Kapazität und zuvor abgelehnte Teilnehmer-Zeitfenster-Paare. Surveyor versucht, den Fortschritt fair und die Zuweisungen über die verfügbaren Tage zu verteilen.

Automatische Erzeugung erstellt ausschließlich gewöhnliche Zeitfensterzuweisungen und besetzt keine benannten Rollen. Sie kann eine **VERSCHIEBUNG** für eine vorhandene Zuweisung ohne benannte Rolle vorschlagen, wenn der Wechsel dem Plan hilft und sich der freigewordene Platz ebenfalls ausgleichen lässt. Eine Zuweisung mit benannter Rolle wird niemals automatisch verschoben.

Ist **Zuweisungen über die Kapazität hinaus erlauben** aktiviert, versucht Surveyor zuerst, die Anforderungen innerhalb der normalen Kapazität zu erfüllen. Bleiben Anforderungen offen, können zusätzliche Zuweisungen über diese Kapazität hinaus vorgeschlagen werden. Diese Vorschläge beachten weiterhin Anwesenheitsgrenzen, Überschneidungen, benannte Rollen und zuvor abgelehnte Teilnehmer-Zeitfenster-Paare.

Wenn normale Kapazität und gegebenenfalls erlaubte überschneidungsfreie Überbelegung ein Pflichtziel nicht erfüllen können, darf ein Vorschlag Verpflichtungen in freien Plänen überschneiden. Die Zeile zeigt dauerhaft eine Warnung, dass Erforderlich Vorrang vor Frei erhält. Besprechen Sie dies vor dem Anwenden mit dem betroffenen Teilnehmer. Surveyor lässt die Zuweisung im anderen Plan bestehen. Bei Konflikten mit Pflichtplänen verwendet die automatische Erzeugung diese Ausnahme nicht.

Auch wenn kein Vorschlag gefunden wird, kann eine funktionierende Anordnung existieren. Prüfen Sie offene Anforderungen und erwägen Sie manuelle Änderungen, statt von einem unmöglichen Zeitplan auszugehen.

### Erzeugte Vorschläge prüfen

Der Vorschlagsplan zeigt bestätigte Zuweisungen und vorgemerkte Änderungen. Die Zusammenfassung zählt Zeilen mit **Ausstehend**, **Genehmigt** und **Abgelehnt**.

- **Ausstehend** — ein erzeugter Vorschlag wartet auf eine Entscheidung. Wählen Sie **Genehmigen** oder **Ablehnen**.
- **Genehmigt** — zur Anwendung vorgemerkt. Mit **Zurück auf ausstehend** nehmen Sie die Prüfentscheidung vor dem Speichern zurück.
- **Abgelehnt** — abgelehnt. Mit **Genehmigen** oder **Zurück auf ausstehend** können Sie die Entscheidung ändern.
- **Bestätigt** — eine bereits im Ablaufplan vorhandene Zuweisung, kein ausstehender Vorschlag.

Die Ablehnung eines automatisch erzeugten Teilnehmer-Zeitfenster-Paars verhindert, dass eine spätere Erzeugung dasselbe Paar erneut vorschlägt. Wenn Sie es auf Ausstehend zurücksetzen oder genehmigen, wird diese Ablehnungsentscheidung beim Speichern der Prüfung aufgehoben.

### Eine manuelle Zuweisungsänderung vormerken

Verwenden Sie den Vorschlagsplan, wenn eine Korrektur gemeinsam mit erzeugten Vorschlägen geprüft werden soll:

- Wählen Sie unter einem Zielzeitfenster **Vorschlag hinzufügen**.
- Wählen Sie die betroffene Person mit **Teilnehmende Person auswählen**.
- Wählen Sie **Neue Zuweisung**, um einen Teilnehmer hinzuzufügen.
- Wählen Sie **Aus anderem Zeitfenster verschieben** und **Verschieben aus**, um einen Teilnehmer zu verschieben.
- Wählen Sie **Zwei Zuweisungen tauschen** und **Mit Person in diesem Zeitfenster tauschen**, um zwei Zuweisungen ohne Rollen zu tauschen.
- Wählen Sie **Als genehmigt vormerken**, um den Vorgang in die Prüfung aufzunehmen.
- Wählen Sie neben einer bestätigten Zuweisung **Aufhebung vorbereiten**, um ihre Entfernung vorzuschlagen.

Manuelle Zuweisungen und Verschiebungen mit Überschneidungen sind nach Bestätigung weiterhin möglich. Warnungen erscheinen im Hinzufügen-Dialog und bleiben neben der vorgemerkten Zeile sichtbar, damit Sie sie mit dem betroffenen Teilnehmer besprechen können. Eine Verschiebung oder ein Tausch kann nur eine Quellzuweisung ohne benannte Rolle in diesem Plan verwenden. Eine manuell vorgemerkte Zeile beginnt mit dem Status **Genehmigt**. Entfernen oder setzen Sie sie vor dem Speichern zurück, wenn sie nicht angewendet werden soll.

Wenn Sie den Prüfstatus eines ausdrücklich festgelegten Tauschs ändern oder ihn entfernen, werden beide Zeilen gemeinsam geändert. Ältere gespeicherte Verschiebungen können Ihre Entscheidung in **Gegenstück des Tauschs wählen** benötigen: Wählen Sie unter **Gegenstück** die beabsichtigte entgegengesetzte Verschiebung für einen echten Tausch oder **Unabhängige Verschiebung (kein Tauschpartner)** für einen einzelnen Wechsel. Wählen Sie danach **Ausgewähltes Gegenstück verwenden**. Gegenläufige Verschiebungen beweisen keinen Tausch, auch wenn nur ein möglicher Partner vorhanden ist. Prüfen Sie die Personen sowie die ursprünglichen und neuen Zeitfenster. **Abbrechen** lässt die Prüfzeilen unverändert.

### Die Prüfung speichern und anwenden

1. Prüfen Sie den vollständigen vorgemerkten Stapel und seine dauerhaft angezeigten Zeilenwarnungen.
2. Besprechen Sie Überschneidungen vor der Anwendung mit den betroffenen Teilnehmern.
3. Wählen Sie **Änderungen speichern**.
4. Erscheint der Dialog **Zuweisungswarnungen** für manuelle Überschneidungen oder Vorschläge mit Vorrang der Pflichtteilnahme vor freiwilliger Teilnahme, wählen Sie **Überschneidungen bestätigen** nur bei beabsichtigter Zustimmung. **Abbrechen** lässt den Entwurf und seine Warnungen sichtbar, ohne die Prüfung zu speichern oder anzuwenden.

Öffnet das Speichern **Gegenstück des Tauschs wählen**, klären Sie diese Verschiebung, prüfen Sie den Stapel und wählen Sie erneut **Änderungen speichern**. Wiederholen Sie dies für weitere ungeklärte Verschiebungen; die Wahl eines Partners oder einer unabhängigen Verschiebung setzt das Speichern nicht automatisch fort. Ist eine Seite eines ausdrücklichen Tauschs blockiert, werden beide Seiten nicht angewendet. Eine unabhängige Verschiebung wird einzeln geprüft.

Surveyor speichert die Prüfzustände und wendet Vorgänge mit dem Status **Genehmigt** an, die seine Prüfungen bestehen. **Ausstehend** und **Abgelehnt** ändern den Ablaufplan nicht. Vor der Anwendung prüft Surveyor Plan und Teilnehmer erneut, einschließlich Quellzuweisungen, doppelter Ziele, Anwesenheit, Ankunfts- und Abreisegrenzen, Überschneidungen, benannter Rollen und Kapazität. Manuelle Überschneidungen und Überschneidungen mit Vorrang der Pflichtteilnahme vor freiwilliger Teilnahme können bestätigt werden. Andere blockierende Warnungen überspringen den Vorgang weiterhin. Eine veränderte Überschneidung erfordert eine neue Prüfung und Bestätigung, bevor irgendein Teil des Stapels gespeichert wird.

Kontrollieren Sie danach die gemeldeten Zahlen für angewendete und übersprungene Änderungen sowie verbleibende Zeilenwarnungen. Prüfen Sie das Ergebnis jedes beabsichtigten Tauschs. Die Seite lädt Ablaufplan und Teilnehmerfortschritt neu. Angewendete Zeilen verlassen die aktive Prüfung und bleiben als Historie erhalten. Nach Ablauf der Bindungsfrist berechnet Surveyor nach einer erfolgreichen Anwendung ersetzbare ausstehende Vorschläge erneut. Meldet eine Warnung, dass die Änderungen gespeichert wurden, aber die Vorschläge nicht aktualisiert werden konnten, bleiben die angewendeten Änderungen gespeichert. Prüfen Sie den aktualisierten Ablaufplan und versuchen Sie die Berechnung mit **Automatisch erstellen** erneut. Vor der Frist wählen Sie für eine neue Berechnung erneut **Automatisch erstellen**.

### Grenzen der erweiterten Funktionen

Beachten Sie diese Grenzen:

- Die automatische Erzeugung wählt oder besetzt keine benannten Rollen.
- Die Anforderungsabdeckung vergleicht Summen und beweist keinen konfliktfreien Zeitplan.
- Vorhandene Zuweisungen mit benannten Rollen werden nicht automatisch verschoben.
- Eine Ablehnung verhindert erneute Vorschläge für denselben Teilnehmer im selben Zeitfenster. Ein Ablehnungsgrund oder Ablaufdatum wird nicht angezeigt.
- Automatische Vorschläge können Anforderungen offenlassen, auch wenn ein passender Zeitplan möglich ist.
- Optionale Überbelegung ist ein letzter Ausweg und umgeht niemals Anwesenheits- oder Überschneidungsregeln.
- Surveyor benachrichtigt Teilnehmer nicht, wenn ein Organisator Planänderungen anwendet. Kommunizieren Sie den endgültigen Zuweisungsplan separat.

## Einen Plan archivieren oder wiederherstellen

Eigentümer und Organisatoren mit **Metadaten bearbeiten** können **Entitätseinstellungen** → **Aktionen** → **Archivierung** öffnen und **Für alle archivieren** oder **Für alle wiederherstellen** verwenden. Die Archivierung erhält Zeitfenster, Rollen, Zuweisungen, Anforderungen, Bilder und bestehende Berechtigungen. Normale erlaubte Aktionen bleiben verfügbar. Die gewöhnliche Planansicht zeigt gegebenenfalls nur **Dieser Eintrag ist archiviert.**.

Ein eigenständiger Plan kann nach seinem einschließlich gerechneten Enddatum und der für die Website eingestellten Verzögerung automatisch archiviert werden. Die Wiederherstellung pausiert die automatische Archivierung, bis Sie **Automatische Archivierung fortsetzen** wählen. **Automatische Archivierung pausieren** ist auch schon vor der Archivierung verfügbar.

Ein verknüpfter Plan folgt dem Archivierungszeitplan seiner Veranstaltung, auch wenn seine eigenen Daten abweichen. Der Abschnitt **Archivierung** in **Entitätseinstellungen** erklärt, wann zuerst die Veranstaltung wiederhergestellt werden muss, und bietet bei entsprechender Berechtigung **Veranstaltung öffnen**. Eine Wiederherstellung der Veranstaltung lässt unabhängig archivierte Pläne archiviert. Unter einer archivierten Veranstaltung erstellte Pläne erben diesen Zustand sofort.

Archivierte Pläne finden Sie unter **Archiviert und ausgeblendet** in [Ihrer Übersicht](DASHBOARD.md#find-archived-and-hidden-items). **Für mich ausblenden**, **Für mich einblenden** und **Standardsichtbarkeit verwenden** ändern nur die Einordnung in der Übersicht des aktiven Profils.

## Problemlösung

### Ich sehe Anmeldung erforderlich

Der Plan ist mit einer Veranstaltung verknüpft, und das aktive Profil ist nicht dafür angemeldet. Melden Sie dasselbe Profil an, wechseln Sie zum angemeldeten Profil oder fragen Sie den Organisator, ob externe Teilnahme freigegeben werden soll.

### Mitmachen oder Übernehmen ist nicht verfügbar

Prüfen Sie, ob:

- das Zeitfenster voll und Überbelegung deaktiviert ist;
- die Bindungsfrist des Plans abgelaufen ist;
- Ihrem aktiven Profil Planzugang oder die nötige Teilnahmeberechtigung fehlt;
- ein verknüpfter Plan eine Veranstaltungsanmeldung verlangt; oder
- die benannte Rolle bereits von einem anderen Teilnehmer besetzt ist.

### Ein Zeitfenster erscheint nicht unter Offene Aktivitäten

**Offene Aktivitäten** enthält nur Zeitfenster unterhalb ihrer normalen Kapazität. Ein volles Zeitfenster bleibt ausgeschlossen, selbst wenn unter **Alle Aktivitäten** die Aktion **Voll — trotzdem teilnehmen** verfügbar ist.

### Ich bin mit dem falschen Profil beigetreten

Öffnen Sie das Benutzermenü und prüfen Sie das aktive Profil. Benutzer vollständiger Konten können über **Deine Profile** wechseln. Zuweisungen bleiben mit dem Profil verbunden, das sie erstellt hat. Verlassen Sie das Zeitfenster mit diesem Profil oder bitten Sie einen Organisator um Korrektur.

### Ich kann Zeitfenster, Rollen, Teilnehmer, Regeln, Einstellungen oder Exporte nicht bearbeiten

Diese Funktionen hängen von unterschiedlichen Berechtigungen ab. Bitten Sie den Eigentümer, nur die für Ihre Organisatoraufgabe benötigten Fähigkeiten freizugeben. Siehe [Berechtigungen und Freigaben](PERMISSIONS.md#delegate-a-limited-organizer).

### Meine Änderungen unter Regeln & automatische Zuweisung sind verloren gegangen

Verwenden Sie je nach Abschnitt **Einstellungen speichern**, **Anforderungseinstellungen speichern** oder **Änderungen speichern**. Die Seite warnt vor ungespeicherten Anforderungsänderungen. Verlassen Sie sich aber nicht darauf, dass Navigation sie automatisch speichert.

### Automatisch erstellen ist deaktiviert

Der Plan muss mit einer Veranstaltung verknüpft sein, **Zuweisungsmodus** muss auf **Erforderlich** stehen und Ihr Profil benötigt **Zuweisungen verwalten**. Der Plan muss außerdem die aktuelle Höchstdauer der Website einhalten. Speichern Sie vor der Erzeugung eine vollständige Anforderungstabelle. Bei einem längeren Plan bleiben gespeicherte Werte seitenweise lesbar und die manuelle Prüfung verfügbar.

### Die Abdeckungsprüfung meldet eine unvollständige Konfiguration

Prüfen Sie jede Zeile unter **Anforderungen nach Aufenthaltsdauer**. Der Pflichtmodus verlangt eine nicht negative ganze Zahl für jede mögliche Anwesenheitsdauer. Korrigieren Sie auch ungültige Rollenanforderungen und Teilnehmerausnahmen und wählen Sie danach **Anforderungseinstellungen speichern**.

### Die Vorschlagsberechnung ist veraltet oder fehlgeschlagen

Eine veraltete Berechnung bedeutet, dass sich relevante Plandaten während der Berechnung geändert haben. Wählen Sie bei den Zuweisungsvorschlägen **Erneut laden**, prüfen Sie gespeicherte Anforderungen und aktuelle Zuweisungen und wählen Sie erneut **Automatisch erstellen**. Ein Fehler beim Erzeugen von Vorschlägen lässt den Ablaufplan unverändert. Schlägt die Berechnung nach der Bestätigung gespeicherter Änderungen durch **Änderungen speichern** fehl, bleiben die angewendeten Änderungen gespeichert. Prüfen Sie den Ablaufplan und versuchen Sie die Berechnung mit **Automatisch erstellen** erneut.

### Ein Teilnehmer benötigt nach der Erzeugung weitere Aktivitäten

Prüfen Sie, ob der Teilnehmer innerhalb seiner Anwesenheit geeignete, überschneidungsfreie Zeitfenster hat. Kontrollieren Sie Kapazität, Ankunfts- und Abreiseschalter, benannte Rollen sowie abgelehnte Teilnehmer-Zeitfenster-Paare. Eine manuelle Zuweisung, Verschiebung oder ein Tausch kann Anforderungen erfüllen, die automatische Vorschläge offenließen.

### Eine genehmigte Änderung wurde nicht angewendet

Eine genehmigte Änderung kann übersprungen werden, wenn sich der Zeitplan geändert hat oder die Zuweisung nicht mehr erlaubt ist. Laden Sie die Prüfung neu und kontrollieren Sie bestehende Zuweisungen, doppelte Zuweisungen, Anwesenheit, Überschneidungen, benannte Rollen und Kapazität. Korrigieren Sie den Ablaufplan oder merken Sie eine andere Änderung vor. Eine Genehmigung setzt diese Regeln nicht außer Kraft.

## Verwandte Anleitungen

- [Erste Schritte](GETTING_STARTED.md) — Konten, Gäste und Profile.
- [Veranstaltungen](EVENTS.md) — Anmeldung, Anwesenheitsdaten und Veranstaltungsverwaltung.
- [Berechtigungen und Freigaben](PERMISSIONS.md) — Ansicht, Teilnahme, Verwaltung, Export und Delegation.
- [Ihre Übersicht](DASHBOARD.md) — Mit dem aktiven Profil verbundene Pläne finden.
