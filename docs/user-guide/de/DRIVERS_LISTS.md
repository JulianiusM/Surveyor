# Fahrgemeinschaftslisten
<!--
documentation-metadata
audience: Fahrer; Mitfahrer; Transportorganisatoren
owner: drivers-list feature maintainers
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: canonical Access, page admission, protected information and feature-specific actions checked against current source and locale labels
source-anchors: docs/user-guide/en/DRIVERS_LISTS.md; src/frontend/features/drivers/; src/frontend/components/entity/EntitySettingsDialog.vue; src/common/locales/; src/frontend/components/entity/PermissionCreationEditor.vue; src/frontend/; src/backend/controller/helpController.ts; src/backend/modules/lists/reading.ts; src/backend/modules/lists/management/actions.ts; src/frontend/features/drivers/DriversPage.vue
heading-anchors: 1:drivers-lists; 2:choose-your-task; 2:understand-drivers-rides-and-assignments; 2:open-and-read-a-drivers-list; 3:read-the-driver-table; 2:take-a-passenger-place; 3:remove-yourself-from-a-ride; 2:offer-a-ride; 3:correct-the-displayed-driver-name; 2:open-a-list-as-a-guest; 2:understand-the-counters; 3:counter-examples; 2:create-a-drivers-list; 3:1-open-the-creation-form; 3:2-enter-the-list-details; 3:3-review-sharing-before-creation; 3:4-create-and-test-the-list; 2:manage-list-content; 3:edit-the-list-title-or-description; 2:manage-ride-offers; 3:edit-a-ride-description; 3:change-passenger-capacity; 3:reorder-rides; 3:remove-another-passenger; 3:delete-a-ride-offer; 2:manage-the-header-image; 2:link-a-drivers-list-to-an-event; 2:configure-sharing-and-permissions; 3:privacy-before-sharing; 2:duplicate-or-delete-a-drivers-list; 3:duplicate-a-list; 3:delete-a-complete-list; 2:capabilities-and-limits; 2:practical-examples; 3:separate-outbound-and-return-journeys; 3:several-departure-times; 3:event-transport; 2:archive-or-restore-a-list; 2:troubleshooting; 3:add-new-item-is-missing; 3:the-wrong-driver-name-appears; 3:take-is-missing-or-does-not-work; 3:an-event-linked-list-says-registration-is-required; 3:the-participant-number-seems-too-low; 3:the-list-is-missing-from-your-overview; 3:i-cannot-edit-or-remove-another-person-s-row-or-assignment; 3:a-capacity-change-would-leave-too-many-passengers; 2:related-guides
next-review: drivers-visible-UI-or-behavior-change
-->

Fahrgemeinschaftslisten koordinieren Fahrtangebote und Mitfahrplätze. Jede Zeile ist ein Fahrtangebot des aktiven Profils, das sie erstellt hat. Andere Teilnehmer können einen freien Mitfahrplatz übernehmen.

> **Fahrernamen stammen aus Profilen.** Unter **Fahrer** steht der Name des Profils, das die Zeile hinzugefügt hat. Dieses Feld lässt sich in der Fahrgemeinschaftsliste nicht bearbeiten. Ist der angezeigte Name falsch, ändern Sie den Profilnamen unter **Profileinstellungen**.

> **Fahrtbeschreibungen sind gemeinsam sichtbar.** Wer die Liste öffnen darf, kann Fahrtbeschreibungen lesen. Für Namen gelten eigene Zugriffsregeln. Nutzen Sie für vertrauliche Kontakt- oder Ortsangaben einen privaten Kanal.

## Wählen Sie Ihre Aufgabe

- [Einen Mitfahrplatz übernehmen](#take-a-passenger-place)
- [Sich aus einer Fahrt austragen](#remove-yourself-from-a-ride)
- [Eine Fahrt anbieten](#offer-a-ride)
- [Eine Liste als Gast öffnen](#open-a-list-as-a-guest)
- [Die Zähler verstehen](#understand-the-counters)
- [Eine Fahrgemeinschaftsliste erstellen](#create-a-drivers-list)
- [Fahrtangebote bearbeiten, sortieren oder löschen](#manage-ride-offers)
- [Eine Liste mit einer Veranstaltung verknüpfen](#link-a-drivers-list-to-an-event)
- [Berechtigungen einrichten](#configure-sharing-and-permissions)
- [Eine Liste duplizieren oder löschen](#duplicate-or-delete-a-drivers-list)
- [Probleme mit einer Fahrgemeinschaftsliste lösen](#troubleshooting)

## Fahrer, Fahrten und Zuweisungen verstehen

Eine Fahrgemeinschaftsliste enthält drei miteinander verbundene Arten von Informationen:

| Information | Bedeutung |
|---|---|
| Fahrgemeinschaftsliste | Gemeinsamer Titel, Beschreibung, optionale Veranstaltung, Bild und Berechtigungen. |
| Fahrerzeile | Ein von einem Profil erstelltes Fahrtangebot mit gemeinsamer Beschreibung und Mitfahrkapazität. |
| Zuweisung | Ein Profil übernimmt einen Mitfahrplatz in einer Fahrerzeile. |

Ein Fahrer kann mehrere Zeilen für unterschiedliche Abfahrtszeiten, Strecken, Teilstrecken oder Fahrzeuge hinzufügen. Derselbe Profilname erscheint dann in jeder dieser Zeilen. Ein Fahrer wird nicht automatisch als Mitfahrer seiner eigenen Zeile zugewiesen und belegt keinen der Mitfahrplätze.

Ein Mitfahrer kann mehrere Zeilen übernehmen. Das ist sinnvoll, wenn die Zeilen unterschiedliche Teilstrecken darstellen. Sind die Zeilen Alternativen für dieselbe Fahrt, entfernen Sie nach der Auswahl einer anderen Fahrt die bisherige Zuweisung.

## Eine Fahrgemeinschaftsliste öffnen und lesen

Öffnen Sie den vom Organisator bereitgestellten Link, wählen Sie die Liste in einer Veranstaltung aus oder öffnen Sie sie über [Ihre Übersicht](DASHBOARD.md).

- Mit einem aktiven Profil öffnet Surveyor eine eigenständige Liste direkt.
- Bei einer privaten Liste können Sie sich anmelden oder den angebotenen Gastzugang wählen, wenn Sie abgemeldet sind.
- Bei verknüpften Listen kann Ihre Veranstaltungsanmeldung die Freigabe für Teilnehmende wirksam machen. Zum Öffnen brauchen Sie eine Freigabe für die Liste.

Prüfen Sie das aktive Profil im Benutzermenü. Fahrtangebote und Mitfahrzuweisungen gehören diesem Profil, nicht dem vollständigen Benutzerkonto insgesamt.

### Die Fahrertabelle lesen

| Spalte | Bedeutung |
|---|---|
| **Fahrer** | Profilname der Person, die das Fahrtangebot erstellt hat. |
| **Beschreibung** | Gemeinsam sichtbare Angaben zu Fahrzeug, Strecke, Treffpunkt, Abfahrt, Gepäck oder Barrierefreiheit. |
| **Zusagen** | Profilnamen der Mitfahrer, die **Mitfahren** gewählt haben. |
| **Zusagen / Maximum** | Aktuelle Mitfahrzuweisungen und maximale Anzahl der Mitfahrplätze. |
| **Aktion** | **Mitfahren**, **Entfernen**, **Voll** und die für das aktive Profil verfügbaren Organisatorfunktionen. |

**Max. Anzahl** ist die Anzahl der Mitfahrplätze ohne Fahrer. Ein Auto für einen Fahrer und drei Mitfahrer erhält beispielsweise **Max. Anzahl** `3`.

## Einen Mitfahrplatz übernehmen

Für eine Zeile mit einem freien Platz:

1. Prüfen Sie Fahrer, Beschreibung, Treffpunkt und Abfahrtsangaben.
2. Wählen Sie **Mitfahren**.
3. Prüfen Sie, ob der Name des aktiven Profils unter **Zusagen** erscheint.
4. Prüfen Sie, ob sich **Zusagen / Maximum** erhöht.

Sobald die maximale Anzahl erreicht ist, zeigt die Zeile **Voll**. Für den eigenen Platz brauchen Sie neben dem Seitenzugang das Recht zur eigenen Teilnahme.

### Sich aus einer Fahrt austragen

1. Suchen Sie die Zeile, der das aktive Profil zugewiesen ist.
2. Wählen Sie in der Spalte **Aktion** die Schaltfläche **Entfernen**.
3. Prüfen Sie, ob der Profilname verschwindet und der Zähler sinkt.

Das kleine **×** neben einem zugewiesenen Namen ist eine separate Funktion für Fahrer oder Organisatoren, um eine andere Person zu entfernen. Mitfahrer sollten normalerweise ihre eigene Schaltfläche **Entfernen** verwenden.

Fahrer oder Mitfahrer finden eine Liste unter **Deine Teilnahmen**, nachdem das aktive Profil eine Fahrt angeboten oder einen Mitfahrplatz übernommen hat. Eigentümer und Personen mit Verwaltungszugang finden sie außerdem unter **Verwaltbare Einträge**.

## Eine Fahrt anbieten

Ein Profil benötigt das Recht, Einträge hinzuzufügen, damit **Neuen Gegenstand hinzufügen** angezeigt wird. Das Öffnen der Liste oder eine Anmeldung zur verknüpften Veranstaltung allein berechtigt noch nicht zum Hinzufügen einer Fahrerzeile.

1. Öffnen Sie die Fahrgemeinschaftsliste mit dem Profil, das als Fahrer erscheinen soll.
2. Suchen Sie unterhalb der Tabelle **Neuen Gegenstand hinzufügen**.
3. Prüfen Sie das schreibgeschützte Feld **Fahrer**. Es zeigt den Namen des aktiven Profils.
4. Tragen Sie unter **Beschreibung** die nicht vertraulichen organisatorischen Angaben ein, die Teilnehmer benötigen.
5. Setzen Sie **Max. Anzahl** auf die Anzahl der Mitfahrplätze, als ganze Zahl von mindestens 1.
6. Wählen Sie **Hinzufügen**.

Die neue Zeile erscheint mit diesem Profil als Eigentümer. Eine hilfreiche Beschreibung kann enthalten:

- Ausgangsort oder Treffpunkt;
- Ziel oder Teilstrecke;
- Abfahrtsdatum und -zeit;
- Fahrzeugbeschreibung;
- Einschränkungen bei Gepäck oder Barrierefreiheit; und
- einen öffentlich sichtbaren Koordinationshinweis.

Nutzen Sie für persönliche Kontaktdaten einen privaten Kommunikationskanal. Surveyor bietet kein privates Kontaktfeld und keine Direktnachrichten zwischen Fahrer und Mitfahrern.

### Den angezeigten Fahrernamen korrigieren

Die Spalte **Fahrer** lässt sich nicht in der Liste bearbeiten, weil sie das Profil bezeichnet, dem die Zeile gehört.

- Um den angezeigten Namen dieses Profils überall zu ändern, öffnen Sie das Profilmenü und wählen **Profileinstellungen**.
- Hat das falsche Profil die Zeile erstellt, löschen Sie die Zeile, wechseln zum gewünschten Profil und legen das Fahrtangebot erneut an.

Eine Änderung des Profilnamens wirkt überall, wo Surveyor dieses Profil anzeigt. Es handelt sich nicht um einen Spitznamen nur für diese Liste.

## Eine Liste als Gast öffnen

Gastfunktionen richten sich nach Zugang und Berechtigungen, nicht allein nach dem Gaststatus.

Für eine eigenständige Liste:

1. Öffnen Sie die Einladung zur Fahrgemeinschaftsliste.
2. Wenn Sie abgemeldet sind und der Gastzugang angeboten wird, wählen Sie **Als Gast fortfahren**.
3. Geben Sie einen Anzeigenamen und möglichst eine E-Mail-Adresse ein.
4. Bewahren Sie den von Surveyor gesendeten oder angezeigten privaten Gastlink auf.
5. Nutzen Sie die für dieses Gastprofil freigegebenen Funktionen.

Öffnen Sie bei einer mit einer Veranstaltung verknüpften Liste zuerst die Veranstaltungseinladung und melden Sie das Gastprofil zur Veranstaltung an. Öffnen Sie anschließend die Fahrgemeinschaftsliste aus der Veranstaltung. Der Organisator kann dem Gastprofil auch unabhängig von der Anmeldung Zugang zur Liste geben.

Gäste brauchen das Recht, ihren eigenen Mitfahrplatz zu übernehmen oder aufzugeben. Für ein Fahrtangebot brauchen sie das Recht, Einträge hinzuzufügen. Siehe [Erste Schritte — Gastzugang per E-Mail wiederherstellen](GETTING_STARTED.md#recover-guest-access-by-email), [Veranstaltungen](EVENTS.md) und [Berechtigungen und Freigaben](PERMISSIONS.md).

## Die Zähler verstehen

Oben auf der Seite stehen vier unterschiedliche Kennzahlen:

- **Teilnehmende** — unterschiedliche Profile, die mindestens einer Fahrerzeile zugewiesen sind. Ein Fahrer, der ausschließlich eine Fahrt anbietet, zählt nicht mit. Derselbe Mitfahrer wird auch bei mehreren zugewiesenen Zeilen nur einmal gezählt.
- **Fahrer** — Anzahl der Fahrerzeilen, nicht der unterschiedlichen Personen. Ein Profil mit drei Fahrtangeboten trägt drei Zeilen bei.
- **offen** — Fahrerzeilen mit mindestens einem verbleibenden Mitfahrplatz.
- **leer** — Fahrerzeilen ohne Mitfahrzuweisungen.

Diese Werte beantworten unterschiedliche Fragen. **Teilnehmende** ist weder die Anzahl der Fahrerzeilen noch die Anzahl aller einzelnen Zuweisungen oder die gesamte Mitfahrkapazität.

### Beispiele für die Zähler

| Zustand der Liste | Teilnehmende | Fahrer | Erklärung |
|---|---:|---:|---|
| Drei Fahrtangebote ohne Mitfahrer | 0 | 3 | Reine Fahrerzeilen erhöhen die Teilnehmerzahl nicht. |
| Eine Person übernimmt zwei unterschiedliche Zeilen | 1 | 2 | Die zugewiesene Person wird über die gesamte Liste nur einmal gezählt. |
| Zwei verschiedene Personen übernehmen jeweils eine Zeile | 2 | 2 | Jede unterschiedliche zugewiesene Person zählt einmal. |
| Ein Fahrer übernimmt zusätzlich einen Platz in einer Zeile | 1 | Mindestens 1 | Das Profil zählt wegen seiner Mitfahrzuweisung, nicht wegen seiner Rolle als Fahrer. |

## Eine Fahrgemeinschaftsliste erstellen

Das Erstellen setzt ein angemeldetes vollständiges Benutzerkonto voraus. Ein Gast darf bei entsprechender Berechtigung teilnehmen, aber keine Liste erstellen. Das aktive Profil wird Eigentümer.

### 1. Das Erstellungsformular öffnen

1. Öffnen Sie **Neu** in der oberen Navigation.
2. Wählen Sie unter **Organisieren & teilen** den Eintrag **Fahrerliste**.

Wer die Veranstaltung verknüpfen und eine Liste erstellen darf, kann stattdessen die **Veranstaltungsverwaltung** öffnen, **Fahrerlisten der Veranstaltung** aufklappen und **Neue Fahrerliste erstellen** wählen. Die Veranstaltung ist dann vorausgewählt.

### 2. Die Listendetails eingeben

| Feld | Eingabe |
|---|---|
| **Titel \*** | Ein erforderlicher Name, den Teilnehmer wiedererkennen. |
| **Beschreibung (optional)** | Gemeinsam sichtbare allgemeine Hinweise, gemeinsame Treffpunktangaben oder der Umfang des Transports. |
| **Kopfbild (optional)** | Optionales JPEG-, PNG- oder GIF-Bild bis 10 MiB. |
| **Veranstaltung zuordnen (optional)** | Eine Veranstaltung, mit der das aktuelle Profil die Liste verknüpfen darf, einschließlich vergangener oder archivierter Veranstaltungen; für eine eigenständige Liste **Keine Veranstaltung** wählen. |
| **Zugriff** | Anfängliche Zielgruppenberechtigungen der neuen Liste. |

Das Erstellungsformular legt keine Fahrerzeilen an. Erstellen Sie zuerst die Liste, geben Sie der gewünschten Zielgruppe das Recht zum Hinzufügen und lassen Sie jeden Fahrer sein Fahrtangebot unter dem richtigen aktiven Profil hinzufügen.

### 3. Die Freigaben vor dem Erstellen prüfen

Prüfen Sie im Erstellungsformular unter **Zugriff**, wer die Liste öffnen, Fahrten anbieten oder Plätze übernehmen darf.

Bei einer mit einer Veranstaltung verknüpften Liste ist das Recht zum Hinzufügen für die Zielgruppe **Teilnehmende** eine übliche Möglichkeit, Fahrtangebote auf angemeldete Veranstaltungsteilnehmer zu beschränken. Andere Regeln sind möglich; siehe [Berechtigungen und Freigaben](PERMISSIONS.md).

### 4. Die Liste erstellen und prüfen

1. Wählen Sie **Liste erstellen**.
2. Fügen Sie mit dem vorgesehenen Fahrerprofil ein Testangebot hinzu.
3. Öffnen Sie den Link mit einem Teilnehmer- oder Testprofil.
4. Prüfen Sie, ob Seitenzugang, **Mitfahren**, **Entfernen** und **Neuen Gegenstand hinzufügen** den gewählten Berechtigungen entsprechen.
5. Entfernen Sie die Testdaten, sobald sie nicht mehr gebraucht werden.

## Den Listeninhalt verwalten

### Den Listentitel oder die Beschreibung bearbeiten

Ein berechtigter Bearbeiter sieht im Listenkopf **Entitätseinstellungen**. Der Dialog enthält nur die Felder und Aktionen, die das aktive Profil verwenden darf.

1. Öffnen Sie **Entitätseinstellungen**.
2. Ändern Sie unter **Allgemein** → **Details** die verfügbaren Felder **Titel** oder **Beschreibung**.
3. Wählen Sie **Eigenschaften speichern**.

Titel und allgemeine Beschreibung haben eigene Bearbeitungsrechte. Die Beschreibung lässt sich unter **Entitätseinstellungen** bearbeiten. Jeder Abschnitt speichert separat. Das Speichern lässt die Seite geöffnet und erhält unvollständige Eingaben anderer Abschnitte. Ein fehlgeschlagenes Speichern erhält den Entwurf. Beim Schließen mit ungespeicherten Änderungen entscheiden Sie, ob Sie diese verwerfen möchten; brechen Sie das Schließen ab, um weiterzubearbeiten.

## Fahrtangebote verwalten

### Eine Fahrtbeschreibung bearbeiten

Wenn Sie die Fahrtbeschreibung bearbeiten dürfen, doppelklicken Sie auf **Beschreibung**. Ändern Sie die gemeinsam sichtbaren Angaben und speichern Sie mit **Enter** oder einem Klick außerhalb. **Escape** bricht die Änderung ab.

### Die Mitfahrkapazität ändern

Wenn Sie die Mitfahrkapazität ändern dürfen, doppelklicken Sie auf den Maximalwert unter **Zusagen / Maximum**. Geben Sie eine ganze Zahl von mindestens 1 ein und speichern Sie mit **Enter** oder einem Klick außerhalb. **Escape** bricht die Änderung ab.

Senken Sie die Höchstzahl nicht unter die sichtbare Anzahl zugewiesener Mitfahrer. Entfernen oder verschieben Sie zuerst Mitfahrer und reduzieren Sie danach die Kapazität.

### Fahrten neu sortieren

Wer die Liste sortieren darf, kann Zeilen in eine neue Reihenfolge ziehen. So lassen sich Fahrten nach Teilstrecke, Abfahrtszeit, Ausgangsort oder Ziel gruppieren.

### Einen anderen Mitfahrer entfernen

Wer die Mitfahrer der eigenen Fahrt oder fremde Zuweisungen verwalten darf, sieht neben jedem Mitfahrernamen ein kleines **×**. Wählen Sie es, um diese Zuweisung zu entfernen. Das Mitfahrerprofil und seine Veranstaltungsanmeldung werden dadurch nicht gelöscht.

### Ein Fahrtangebot löschen

Die Papierkorbschaltfläche erscheint, wenn Sie die Fahrt löschen dürfen.

1. Wählen Sie die Papierkorbschaltfläche.
2. Bestätigen Sie **Diesen Fahrer dauerhaft löschen?**.

Das Löschen entfernt dieses Fahrtangebot und alle zugehörigen Mitfahrzuweisungen dauerhaft. Die Profile von Fahrer und Mitfahrern bleiben erhalten.

## Das Titelbild verwalten

Wenn Sie das Kopfzeilenbild verwalten dürfen, können Sie **Entitätseinstellungen** → **Allgemein** → **Kopfzeilenbild** öffnen. Wählen Sie **Bild auswählen**, eine Datei und anschließend **Hochladen**, um das Bild hinzuzufügen oder zu ersetzen. Zum Löschen wählen Sie **Bild entfernen** und bestätigen.

Der Upload akzeptiert JPEG-, PNG- und GIF-Bilder bis 10 MiB. Beim Ersetzen oder Entfernen wird das bisherige Bild dauerhaft gelöscht.

## Eine Fahrgemeinschaftsliste mit einer Veranstaltung verknüpfen

Verwenden Sie beim Erstellen **Veranstaltung zuordnen (optional)**, wenn der Transport zu einer Veranstaltung gehört.

Eine verknüpfte Liste:

- erscheint unter **Fahrerlisten der Veranstaltung**;
- zeigt **Zur Veranstaltung**, wenn das Profil die Veranstaltung öffnen darf;
- verwendet die Anmeldung dafür, ob die Freigabe für Teilnehmende gilt. Alle Personen brauchen eine Freigabe, um die Liste zu öffnen;
- wird entfernt, wenn ihre Veranstaltung endgültig gelöscht wird. Alle betroffenen Pläne und Listen müssen dem Veranstaltungseigentümer gehören.

Beim Erstellen aus der Veranstaltungsverwaltung ist diese Veranstaltung vorausgewählt. Die Auswahl enthält berechtigte vergangene Veranstaltungen sowie solche nach Ablauf der Frist oder im Archiv. Verwenden Sie die Text-, Datums- und Zustandsfilter oder **Keine Veranstaltung**; [Eine Veranstaltung auswählen](EVENTS.md#choose-an-event) erklärt die gemeinsamen Bedienelemente. Bei der Auswahl einer archivierten Veranstaltung zeigt der Auswahldialog die Auswirkung auf die Archivierung.

Öffnen Sie **Entitätseinstellungen** → **Verknüpfte Veranstaltung**. Wählen Sie ein Ziel oder **Keine Veranstaltung**, prüfen Sie die Zugriffsänderungen und speichern Sie. Sie benötigen Berechtigungen für Verknüpfungen der Liste und der ausgewählten Veranstaltung.

Eine geänderte Verknüpfung erhält Fahrten, Mitfahrzuweisungen, Bild, persönliche Übersichtseinstellungen und die unabhängige Archivierung. Der von der Veranstaltung abgeleitete Zugang folgt der neuen Beziehung. Die Verknüpfung mit einer archivierten Veranstaltung fügt geerbte Archivierung hinzu; beim Aufheben entfällt diese Vererbung, eine unabhängig archivierte Liste wird dadurch aber nicht wiederhergestellt. Vorhandene Mitfahrer werden nicht automatisch zur Zielveranstaltung angemeldet.

Die Veranstaltungsanmeldung kann die Freigabe für Teilnehmende wirksam machen. Die Berechtigungen der Fahrgemeinschaftsliste steuern davon getrennt Aktionen wie Platzübernahme, Fahrtangebote, Inhaltsbearbeitung, Entfernen von Zuweisungen und Berechtigungsverwaltung.

## Freigaben und Berechtigungen einrichten

Öffnen Sie **Entitätseinstellungen** → **Zugriff**, um Freigaben für Zielgruppen, Gruppen oder einzelne Profile zu prüfen. Prüfen Sie getrennt, wer die Liste öffnen und wer den eigenen Mitfahrplatz übernehmen oder aufgeben darf.

Prüfen Sie Fahrtangebote, Änderungen der Beschreibung oder Kapazität, die Reihenfolge und das Entfernen von Mitfahrern einzeln. Wer eine Fahrt anlegt, ist Eigentümer dieser Zeile. Für die Verwaltung der eigenen Fahrt und ihrer Mitfahrer gelten getrennte Rechte. Titel, allgemeine Beschreibung, Kopfzeilenbild, Verknüpfung und Duplizieren sind ebenfalls getrennt. [Berechtigungen und Freigaben](PERMISSIONS.md) erklärt das Prüfen und Speichern.

### Datenschutz vor dem Teilen

Die Liste zeigt Fahrtbeschreibungen und belegte Plätze. Der Zugriff auf Teilnehmerdaten steuert die Anzeige der Namen. Fahrer können die Mitfahrer der eigenen Fahrt sehen. Mitfahrer können den Fahrer der eigenen Fahrt sehen. Die allgemeine Listenbeschreibung hat eine eigene Freigabe.

Es gibt keine nur für Organisatoren sichtbare Mitfahrerspalte, keine anonymen Zuweisungen, privaten Fahrtangaben oder Direktnachrichten. Nutzen Sie für Telefonnummern, genaue Wohnadressen, Gesundheitsinformationen und andere sensible Absprachen einen externen privaten Kanal.

## Eine Fahrgemeinschaftsliste duplizieren oder löschen

### Eine Liste duplizieren

Das Duplizieren erfordert ein vollständiges Benutzerkonto und das Recht zum Duplizieren. Beginnen Sie bei **Entitätseinstellungen** der Liste:

1. Öffnen Sie die Fahrgemeinschaftsliste und wählen Sie **Entitätseinstellungen**.
2. Wählen Sie unter **Aktionen** die Aktion **Duplizieren**.
3. Prüfen Sie den vorausgefüllten Titel und die Beschreibung. Öffnen Sie anschließend **Zugriff**, um die Freigaben zu prüfen.
4. Wählen Sie bei Bedarf **Veranstaltung zuordnen (optional)** für die neue Liste.
5. Wählen Sie **Liste erstellen**.
6. Bitten Sie die Fahrer, passende Fahrtangebote unter ihren eigenen aktiven Profilen erneut anzulegen.

Die Kopie ist eine eigenständige Liste. Fahrerzeilen, Mitfahrzuweisungen, die bisherige Veranstaltungsverknüpfung und das Titelbild werden nicht kopiert. Prüfen Sie vor dem Erstellen alle Felder, statt davon auszugehen, dass die Kopie die alte Veranstaltung oder Freigabegrenze übernimmt.

Steht die Liste in Ihrer Übersicht unter **Verwaltbare Einträge**, zeigt ihre Karte bei entsprechender Berechtigung ebenfalls **Duplizieren**. Bei einem Gastprofil ist die Schaltfläche deaktiviert und weist auf das erforderliche vollständige Konto hin.

### Eine vollständige Liste löschen

Nur der Listeneigentümer kann die vollständige Fahrgemeinschaftsliste löschen.

1. Öffnen Sie die Fahrgemeinschaftsliste und wählen Sie **Entitätseinstellungen**.
2. Wählen Sie unter **Aktionen** die Aktion **Endgültig löschen**.
3. Bestätigen Sie die Löschung.

Die Übersichtskarte des Eigentümers bietet weiterhin **Löschen**.

Das Löschen entfernt die Liste, sämtliche Fahrerzeilen und Mitfahrzuweisungen sowie das gespeicherte Titelbild dauerhaft. Eine Wiederherstellung aus dem Archiv kann eine Löschung nicht rückgängig machen. Archivieren Sie, wenn die Liste erhalten bleiben soll. Eine verknüpfte Liste wird auch beim Löschen ihrer Veranstaltung entfernt.

## Funktionen und Grenzen

| Unterstützt | Nicht angeboten |
|---|---|
| Mehrere Fahrtangebote pro Fahrerprofil | Automatische Zuordnung von Fahrern und Mitfahrern |
| Gemeinsame Angaben zu Strecke, Zeit, Treffpunkt, Fahrzeug, Gepäck und Barrierefreiheit | Karten, Navigation oder Entfernungsberechnung |
| Selbstständige Mitfahrzuweisungen mit Kapazitätsgrenze | Wartelisten oder automatische Neuzuweisungen |
| Veranstaltungsbezogene und eigenständige Listen | Wiederkehrende Fahrerrotation oder Zeitplanerstellung |
| Funktionen für Zeileneigentümer und beauftragte Organisatoren | Private Kontaktfelder oder Direktnachrichten |
| Titelbilder, Duplizieren, Archivieren, Wiederherstellen und endgültiges Löschen | Berechnung von Fahrtkosten oder Export |

## Praktische Beispiele

### Getrennte Hin- und Rückfahrten

Ein Fahrer kann **Freitag — Bahnhof zum Camp** und **Sonntag — Camp zum Bahnhof** als zwei Zeilen hinzufügen. Mitfahrer übernehmen jede benötigte Teilstrecke. Derselbe Mitfahrer in beiden Zeilen zählt unter **Teilnehmende** einmal und erzeugt zwei einzelne Zuweisungen.

### Mehrere Abfahrtszeiten

Fügen Sie für jedes Fahrzeug und jede Abfahrtszeit eine Zeile hinzu. Beginnen Sie jede Beschreibung mit Ausgangsort, Ziel und Uhrzeit und sortieren Sie die Zeilen anschließend chronologisch.

### Veranstaltungstransport

Erstellen Sie die Liste über **Fahrerlisten der Veranstaltung**, geben Sie angemeldeten Teilnehmern die benötigten Aktionen frei und halten Sie persönliche Kontaktdaten in einem vereinbarten privaten Kanal. Die Veranstaltungsanmeldung lässt Teilnehmer zur verknüpften Liste zu; deren Berechtigungen steuern das Erstellen von Fahrten und die Zuweisungen.

## Eine Liste archivieren oder wiederherstellen

Wenn Sie die Archivierung verwalten dürfen, können Sie **Entitätseinstellungen** → **Aktionen** → **Archivierung** öffnen und **Für alle archivieren** oder **Für alle wiederherstellen** verwenden. Die Archivierung erhält Fahrten, Mitfahrzuweisungen, Bilder sowie bestehende Zugänge und Aktionen. Fahrgemeinschaftslisten haben kein eigenes Datum für automatische Archivierung; eine verknüpfte Liste erbt die Archivierung ihrer Veranstaltung. Die gewöhnliche Ansicht zeigt gegebenenfalls nur **Dieser Eintrag ist archiviert.**.

Wird die Archivierung von der Veranstaltung geerbt, erklärt der Dialog, dass diese zuerst wiederhergestellt werden muss, und bietet bei entsprechender Berechtigung **Veranstaltung öffnen** an. Eine separat archivierte Liste bleibt archiviert, wenn ihre Veranstaltung wiederhergestellt wird. Archivierte Listen finden Sie unter **Archiviert und ausgeblendet** in [Ihrer Übersicht](DASHBOARD.md#find-archived-and-hidden-items). **Für mich ausblenden**, **Für mich einblenden** und **Standardsichtbarkeit verwenden** ändern nur die Einordnung in der Übersicht des aktiven Profils.

## Problemlösung

### **Neuen Gegenstand hinzufügen** fehlt

Dem aktiven Profil fehlt das Recht, Einträge hinzuzufügen. Veranstaltungsanmeldung und Seitenzugang allein gewähren sie nicht. Bitten Sie den Listeneigentümer oder eine Person, die Freigaben ändern darf, die Einstellungen unter **Zugriff** zu prüfen.

### Der falsche Fahrername erscheint

Prüfen Sie das aktive Profil im Benutzermenü. Der Name stammt aus dem Profil, das die Zeile erstellt hat. Ändern Sie den Anzeigenamen dieses Profils unter **Profileinstellungen**, oder löschen Sie die Zeile und legen Sie sie mit dem gewünschten Profil erneut an.

### **Mitfahren** fehlt oder funktioniert nicht

Prüfen Sie, ob:

- die Zeile bereits **Voll** ist;
- das aktive Profil bereits zugewiesen ist und **Entfernen** verwenden sollte;
- die veranstaltungsbezogene Liste eine Anmeldung voraussetzt; oder
- das Profil die Liste öffnen darf.

### Eine verknüpfte Liste verlangt eine Veranstaltungsanmeldung

Melden Sie das aktive Profil zur Veranstaltung an, oder bitten Sie einen Organisator um eine eigene Freigabe für die Liste, wenn Nichtteilnehmer bewusst Zugang erhalten sollen. Ein Profilwechsel kann sowohl die Veranstaltungsanmeldung als auch Berechtigungen ändern.

### Die Teilnehmerzahl erscheint zu niedrig

**Teilnehmende** zählt ausschließlich unterschiedliche zugewiesene Mitfahrer. Ein Fahrer zählt nicht allein wegen seines Fahrtangebots mit; ein Mitfahrer in mehreren Zeilen wird nur einmal gezählt. **Fahrer** zeigt die Anzahl der Fahrtzeilen, und der jeweilige Wert **Zusagen / Maximum** zeigt deren Kapazität.

### Die Liste fehlt in **Deine Übersicht**

Prüfen Sie das aktive Profil.

Klappen Sie **Archiviert und ausgeblendet** in beiden Übersichtsbereichen auf und entfernen Sie dort gesetzte Filter.

- Eigentümer und Personen mit Verwaltungszugang finden die Liste unter **Verwaltbare Einträge**.
- Fahrer oder Mitfahrer finden sie unter **Deine Teilnahmen**, nachdem sie eine Fahrt angeboten oder einen Platz übernommen haben.
- Das bloße Öffnen des Links erzeugt keine Teilnahme.

### Ich kann die Zeile oder Zuweisung einer anderen Person nicht bearbeiten oder entfernen

Eine Fahrtzeile gehört dem Profil, das sie erstellt hat. Das Verwalten einer anderen Zeile erfordert die entsprechende Listen- oder Elementberechtigung. Bitten Sie den Eigentümer oder eine Person, die Freigaben ändern darf, nur die benötigten Fähigkeiten freizugeben.

### Eine Kapazitätsänderung würde zu viele Mitfahrer zurücklassen

Entfernen oder verschieben Sie zuerst genügend Mitfahrer. Setzen Sie **Max. Anzahl** danach auf eine ganze Zahl von mindestens 1, die nicht unter der sichtbaren Anzahl von Zuweisungen liegt.

## Verwandte Anleitungen

- [Erste Schritte](GETTING_STARTED.md) — Konten, Gäste, Wiederherstellung und aktive Profile.
- [Ihre Übersicht](DASHBOARD.md) — Listen mit eigener Beteiligung und Verwaltungszugriff finden.
- [Berechtigungen und Freigaben](PERMISSIONS.md) — Vollständige Freigabebeispiele und Berechtigungsreferenz.
- [Veranstaltungen](EVENTS.md) — Veranstaltungsanmeldung und verknüpfte Ressourcen.
- [Startseite der Benutzerhilfe](README.md) — Alle Funktionsanleitungen.
