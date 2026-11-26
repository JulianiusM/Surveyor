# Berechtigungen und Freigaben
<!--
documentation-metadata
audience: Organisatoren; Verantwortliche für die Freigabe von Veranstaltungen, Aktivitätenplänen, Packlisten oder Fahrtenlisten
owner: permission-system maintainers
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: Shared Access and creation controls, current permission behavior, and restored Help fragments reviewed against release source.
source-anchors: src/frontend/components/entity/PermissionCreationEditor.vue; src/frontend/components/entity/PermissionAccessEditor.vue; src/frontend/components/entity/EntitySettingsDialog.vue; src/frontend/components/entity/usePreparedAccessSettings.ts; src/backend/modules/permissions/catalogue/catalogue.ts; src/backend/modules/permissions/delivery/access.ts; src/backend/modules/invoice/authority.ts; src/common/locales/de.json; src/backend/controller/helpController.ts
heading-anchors: 1:permissions-and-sharing; 2:open-the-permission-controls; 3:while-creating-an-item; 3:after-creation; 2:configure-group-permissions; 2:add-or-change-a-named-administrator; 2:who-receives-each-grant; 2:four-rules-to-remember; 3:example-of-cumulative-grants; 2:choose-a-common-setup; 2:sharing-recipes; 3:normal-open-collaboration; 3:full-account-profiles-only; 3:registered-event-participants-only; 3:read-only-participation; 3:let-participants-add-entries-without-managing-everybody; 3:delegate-a-limited-organizer; 3:delegate-property-or-event-link-editing; 3:delegate-complete-control; 2:permission-label-reference; 2:preset-reference; 3:initial-selections; 2:parent-and-child-permissions; 2:page-access-is-not-the-same-as-an-action-permission; 2:troubleshooting; 3:a-permission-remains-after-i-cleared-it; 3:permissions-that-seem-to-remain-enabled; 3:a-full-account-user-receives-a-guest-permission; 3:a-participant-cannot-use-an-action-on-a-linked-list-or-plan; 3:an-event-organizer-cannot-open-the-administration-dashboard; 3:an-administrator-appears-but-cannot-do-anything; 3:i-cannot-find-a-guest-in-add-administrator
next-review: permission-or-entity-settings-behavior-change
-->

Unter **Zugriff** legst du fest, wer eine Veranstaltung, einen Aktivitätenplan, eine Packliste oder eine Fahrtenliste öffnen darf und welche Aktionen dort möglich sind.

> **Umfragen haben eigene Regeln für Zugriff und Teilnahme.** Einladungen, Gastzugang und Abstimmungen erklärt die Anleitung [Umfragen](SURVEYS.md).

## Zugriff öffnen

Aktivitätenpläne, Packlisten und Fahrtenlisten zeigen ihre eigenen Berechtigungen sowie die allgemeinen Berechtigungen, die sie verwenden. Nach dem Erstellen zeigen diese Editoren einsehbare Einstellungen ohne Änderungsrecht als Werte. Bei Veranstaltungen bleiben die vollständige Liste und die bisherigen Bedienelemente erhalten.

### Beim Erstellen oder Duplizieren

1. Klappe im Formular **Zugriff** auf. Wähle in der Liste **Zugriff** eine Zielgruppe aus.
2. Öffne **Nutzen**, um festzulegen, was diese Zielgruppe tun darf. Wähle für jede Berechtigung, die du ändern willst, **Erlaubt**, **Verweigern** oder **Erben**.
3. Sende das Formular ab, um den neuen Eintrag und seine Berechtigungen gemeinsam zu speichern. Beim Zuklappen bleibt dein Entwurf erhalten. Prüfe vor dem Teilen einer Kopie die Einstellungen für den neuen Eintrag.

Mit **Profile suchen**, **Profil auswählen** und **Person hinzufügen** kannst du ein Profil aus einem vollständigen Konto einbeziehen. Mit **Gruppe erstellen**, **Name** und **Mitglied hinzufügen** kannst du schon vor dem Erstellen eine Gruppe vorbereiten.

### Nach dem Erstellen

1. Öffne den Eintrag und wähle **Entitätseinstellungen** → **Zugriff**.
2. Wähle in der Liste **Zugriff** eine Zielgruppe, eine Person oder eine Gruppe aus. Ändere die verfügbaren Werte unter **Lokale Einstellung**.
3. Wähle **Änderungen prüfen**, prüfe die Auswirkungen und wähle dann **Speichern**. Wenn sich die Einstellungen inzwischen geändert haben, löse den Konflikt und prüfe deine Änderungen erneut.

Du brauchst die Berechtigung, den Eintrag zu öffnen, bevor du seine Zugriffseinstellungen verwalten kannst.

## Eine Zielgruppe einstellen

Wähle unter **Zugriff** eine Zielgruppe aus und ändere die Berechtigung im passenden Abschnitt, meist unter **Nutzen**.

| Auswahl | Bedeutung für die ausgewählte Einstellung |
|---|---|
| **Erlaubt** | Diese Einstellung gewährt die Berechtigung. |
| **Verweigern** | Diese Einstellung verweigert die Berechtigung ausdrücklich. |
| **Erben** | Andere zutreffende Einstellungen entscheiden über die Berechtigung. |

**Lokale Einstellung** zeigt den Wert für die ausgewählte Zielgruppe, Person oder Gruppe. **Ihre wirksame Berechtigung** zeigt das Ergebnis für dein aktives Profil unter Berücksichtigung aller passenden Einstellungen. Die beiden Werte können sich unterscheiden.

Beim Wechsel zwischen Zielgruppen, Personen und Gruppen bleiben ungespeicherte Änderungen erhalten. Mit **Änderungen prüfen** siehst du vor dem Speichern die Auswirkungen deines Entwurfs. Änderungen an einer Zielgruppe lassen gespeicherte Anmeldungen, Zuordnungen und Rechnungen bestehen.

Mit **Berechtigungsvorlage** bereitest du Berechtigungen für eine bestimmte Aufgabe vor. Mit **Sammeländerung** wählst du eine Einstellung für alle bearbeitbaren Berechtigungen im gewählten Abschnitt. Prüfe die Vorschau, übernimm sie in den Entwurf und prüfe und speichere den Entwurf wie gewohnt.

## Rechte für eine Person oder Gruppe festlegen

Wähle **Person hinzufügen**, gib einen Suchbegriff unter **Profile suchen** ein, wähle das gewünschte Profil unter **Profil auswählen** und wähle unter der Trefferliste **Person hinzufügen**. Lege die Berechtigungen fest und wähle **Änderungen prüfen** und dann **Speichern**. Wähle für eine vorhandene Person ihren Namen in der Liste **Zugriff**. **Wirksame Berechtigungen für dieses Profil** zeigt die Ergebnisse, die du einsehen darfst.

Wenn mehrere Personen dieselben Berechtigungen erhalten sollen, nutze **Gruppe erstellen** und **Mitglied hinzufügen**. Gib der Gruppe einen Namen und lege ihre Berechtigungen fest. Mit **Person entfernen** entfernst du die Einstellungen für diese Person. Mit **Mitglied entfernen** nimmst du sie aus einer Gruppe. Prüfe die Auswirkungen, denn weitere Einstellungen können weiterhin gelten.

## Für wen gilt welche Einstellung?

| Eintrag unter **Zugriff** | Für wen er gilt |
|---|---|
| **Alle** | Alle Besucher, auch ohne Profil. |
| **Personen mit einem Profil** | Personen mit einem Gastprofil oder mit einem Profil aus einem vollständigen Konto. |
| **Gäste** | Personen mit einem Gastprofil. |
| **Personen mit einem Konto** | Personen mit einem Profil aus einem vollständigen Konto. |
| **Teilnehmende** | Profile mit der passenden Veranstaltungsanmeldung. Bei einem verknüpften Plan oder einer Liste kann die Anmeldung für die verknüpfte Veranstaltung maßgeblich sein. |
| Eine Person oder Gruppe mit Namen | Das ausgewählte Profil oder die tatsächlichen Mitglieder der Gruppe. |

Maßgeblich ist das aktive Profil. Ein anderes Profil kann auch im selben Konto andere Rechte haben, etwa als verantwortliches Profil, Gruppenmitglied oder angemeldeter Teilnehmer.

## Wie das wirksame Ergebnis entsteht

1. Eine konkretere ausdrückliche Einstellung hat in der Regel Vorrang vor einer allgemeinen. Die Einstellung für eine Person kann also Vorrang vor einer Zielgruppeneinstellung haben.
2. Widersprechen sich zwei zutreffende Gruppen im selben Eintrag, gilt auf dieser Ebene **Verweigern**. Bei verknüpften Einträgen können auch Einstellungen der Veranstaltung gelten.
3. **Erben** lässt andere Quellen wirksam. Wenn keine zutreffende Einstellung die Berechtigung gewährt, ist sie nicht verfügbar. Wechselst du von **Verweigern** zu **Erben**, kann eine andere Einstellung den Zugriff wieder erlauben.
4. Das verantwortliche Profil behält seinen geschützten Zugriff. Freigaben übertragen die Verantwortung für den Eintrag nicht.

### Beispiel für den Vorrang einer persönlichen Einstellung

Du erlaubst Personen mit einem Profil, eine Packliste zu öffnen. Für Alex wählst du bei **Eintrag öffnen** unter **Nutzen** den Wert **Verweigern**. Mit diesem Profil kann Alex die Liste nicht öffnen. Haben **Alle** weiterhin **Eintrag öffnen**, bleibt der Eintrag ohne Profil öffentlich zugänglich. Um diesen Zugriff einzuschränken, ändere die Einstellung für **Alle**.

## Eine passende Freigabe wählen

| Ziel | Anleitung |
|---|---|
| Einen Eintrag öffentlich zugänglich machen | [Offene Zusammenarbeit](#normal-open-collaboration) |
| Ein Profil aus einem vollständigen Konto voraussetzen | [Nur Profile vollständiger Konten](#full-account-profiles-only) |
| Einen verknüpften Eintrag für angemeldete Personen freigeben | [Angemeldete Teilnehmende](#registered-event-participants-only) |
| Eine bestimmte Aufgabe übertragen | [Aufgaben einzeln übertragen](#delegate-a-limited-organizer) |

## Beispiele für Freigaben

### Offene Zusammenarbeit

Wähle für **Alle** unter **Nutzen** bei **Eintrag öffnen** den Wert **Erlaubt**, wenn auch Personen ohne Profil den Eintrag öffnen sollen. Erlaube Aktionen, für die ein Profil nötig ist, in der vorgesehenen Zielgruppe. Prüfe die Freigabe mit einem Profil ohne geschützten Zugriff.

### Nur Profile vollständiger Konten

Wähle für **Personen mit einem Konto** bei **Eintrag öffnen** unter **Nutzen** den Wert **Erlaubt**. Wähle **Verweigern** für **Alle**, um öffentlichen Zugriff zu sperren, und für **Gäste**, um den Zugriff auf Ebene der Gastzielgruppe zu sperren. Prüfe dann konkretere und geerbte Einstellungen, über die Gäste den Eintrag noch öffnen könnten. Teste den Zugriff ohne Anmeldung, mit einem Gastprofil und mit einem Profil aus einem vollständigen Konto.

### Angemeldete Teilnehmende

Verknüpfe den Plan oder die Liste mit der Veranstaltung. Wähle für **Teilnehmende** bei **Eintrag öffnen** unter **Nutzen** den Wert **Erlaubt**. Prüfe, ob allgemeinere Zielgruppen oder andere zutreffende Einstellungen den Zugriff ebenfalls erlauben. Teste den Eintrag mit einem angemeldeten und einem dafür nicht angemeldeten Profil.

### Teilnahme mit Lesezugriff

Erlaube **Eintrag öffnen** für die gewünschte Zielgruppe und prüfe einzeln, welche Informationen du zusätzlich freigeben willst. Prüfe für dieselben Personen die Rechte zum Mitwirken, Hinzufügen, Bearbeiten oder Entfernen. Andere Einstellungen für eine Person oder Gruppe können diese Aktionen weiterhin erlauben.

### Teilnehmende dürfen Einträge hinzufügen

Wenn der Eintrag **Einträge hinzufügen** anbietet, erlaube **Eintrag öffnen** und **Einträge hinzufügen** unter **Nutzen** für die gewünschte Zielgruppe. Bearbeiten und Koordinieren kannst du bei Bedarf gesondert erlauben. Zum Hinzufügen wird ein Profil benötigt.

### Aufgaben einzeln übertragen

Erlaube für die Person **Eintrag öffnen** und nur die Aktionen und Informationen, die sie für ihre Aufgabe braucht. Für den Zugang zur **Veranstaltungsverwaltung** ist zum Beispiel **Zuweisungen anderer verwalten** maßgeblich. Für Daten zu Teilnehmenden, Anwesenheit, Kontakten und Ernährung gelten jeweils eigene Berechtigungen. **Veranstaltung konfigurieren** kann auch den Organisatorzugriff auf die Finanzen der Veranstaltung erlauben. Lies dazu [Rechnungspools](INVOICE_POOLS.md), bevor du diese Aufgabe überträgst.

### Bearbeiten oder Verknüpfen übertragen

Für Titeländerungen erlaube **Titel bearbeiten** und **Eintrag öffnen** unter **Nutzen**. Wer die allgemeine Beschreibung bearbeiten soll, braucht auch die gesonderte Berechtigung, diese Beschreibung zu lesen.

Zum Verknüpfen nutze **Verknüpfungen mit Veranstaltungen sehen** und **Verknüpfungen mit Veranstaltungen verwalten**. Plan oder Liste und Veranstaltung haben jeweils eigene Voraussetzungen für die konkrete Änderung. Öffne **Verknüpfte Veranstaltung**, wähle die Veranstaltung aus, wähle **Berechtigungsänderungen prüfen** und dann **Veranstaltungsverknüpfung speichern**. Die Auswahl erklärt [Eine Veranstaltung auswählen](EVENTS.md#choose-an-event).

### Mehrere Zuständigkeiten sicher übertragen

Gehe von den Aufgaben der Person aus. Erlaube **Nutzen** für diese Aufgaben. Wenn die Person auch Berechtigungen anderer ändern soll, gib ihr gezielt die nötige Verwaltungsberechtigung. Das verantwortliche Profil behält seinen geschützten Zugriff und die ihm vorbehaltenen Aktionen.

## Nutzen, Teilen, Ernennen und Weitergeben

| Abschnitt | Was eine Erlaubnis ermöglicht |
|---|---|
| **Nutzen** | Die Aktion ausführen oder die Informationen lesen, wenn die weiteren Voraussetzungen erfüllt sind. |
| **Teilen** | Für dieselbe Berechtigung den Wert von **Nutzen** für andere ändern. |
| **Ernennen** | Für dieselbe Berechtigung den Wert von **Teilen** für andere ändern. |
| **Weitergeben** | Für dieselbe Berechtigung den Wert von **Ernennen** ändern und, soweit erlaubt, **Weitergeben** gewähren. |

Wer nicht für den Eintrag verantwortlich ist, benötigt zum Ändern einer Berechtigung für andere das eigene wirksame **Nutzen** und die dazugehörige Verwaltungsberechtigung. Andere Berechtigungen bleiben davon unabhängig.

## Startwerte

### Anfängliche Auswahl

Beim Erstellen zeigt **Zugriff** die verfügbaren Startwerte. Wenn **Kein Startwert** angezeigt wird, kannst du selbst einen Wert festlegen. Mit **Erben** überlässt du die Entscheidung ausdrücklich anderen zutreffenden Einstellungen. Auch eine Kopie beginnt mit den Einstellungen für einen neuen Eintrag. Prüfe diese vor dem Teilen.

## Berechtigungen aus einer verknüpften Veranstaltung

Ein Aktivitätenplan, eine Packliste oder eine Fahrtenliste kann ausgewählte Berechtigungen aus der verknüpften Veranstaltung übernehmen. Öffne **Vom ausgewählten Event geerbte Berechtigungen**, um die Auswahl zu sehen. Bestimmte Verknüpfungsberechtigungen werden automatisch übernommen, wenn das aktive Profil sie in der Veranstaltung hat. Einstellungen der Veranstaltung, Einstellungen des Eintrags und die Veranstaltungsanmeldung können das wirksame Ergebnis beeinflussen.

Eine neue oder entfernte Verknüpfung kann ändern, wer über die Veranstaltung Zugriff erhält. Prüfe die Auswirkungen vor dem Bestätigen. Für den normalen Zugriff auf einen verknüpften Eintrag ist weiterhin dessen eigenes wirksames **Eintrag öffnen** maßgeblich.

## Eintrag öffnen und Aktionen ausführen

Mit **Eintrag öffnen** lässt sich der Eintrag öffnen. Viele Aktionen setzen zusätzlich eine eigene Berechtigung, ein Profil oder beispielsweise eine Anmeldung oder Zuordnung voraus. Für Beschreibungen, Angaben zu Teilnehmenden und Exportinhalte gelten getrennte Berechtigungen. Wer nicht eingeloggt ist und den Eintrag nicht öffnen darf, kann zur Anmeldung oder zum Gastzugang weitergeleitet werden. Anschließend braucht das aktive Profil die passenden Berechtigungen.

Wer einen Eintrag archivieren darf, kann deshalb noch nicht die Veranstaltung wiederherstellen, durch die er archiviert ist. **Für mich ausblenden** und **Für mich einblenden** wirken nur in deiner Übersicht. Siehe [Deine Übersicht](DASHBOARD.md#hide-or-show-an-item-only-for-yourself).

## Probleme lösen

### Der Zugriff bleibt trotz Erben bestehen

**Erben** entfernt die ausdrückliche Entscheidung an dieser Stelle. Eine andere Zielgruppe, Gruppe, persönliche oder geerbte Einstellung kann den Zugriff weiter erlauben. Prüfe dazu die wirksame Berechtigung.

### Die Quelle des verbleibenden Zugriffs finden

Prüfe zuerst das aktive Profil. Vergleiche unter **Zugriff** die **Lokale Einstellung** mit **Ihre wirksame Berechtigung**. Nutze für eine ausgewählte Person **Wirksame Berechtigungen für dieses Profil**, wenn die Aktion verfügbar ist. Prüfe ihre Zielgruppen, Gruppen und die verknüpfte Veranstaltung. Wenn es um öffentlichen Zugriff geht, prüfe **Alle** und öffne den Link in einem Browser ohne Anmeldung.

### Ein Profil aus einem vollständigen Konto scheint ein Gastrecht zu haben

**Gäste** gilt für Gastprofile. Prüfe **Personen mit einem Profil** und **Alle**, denn beide gelten auch für Profile aus vollständigen Konten. Prüfe anschließend konkretere Einstellungen.

### Eine Aktion in einer verknüpften Liste oder einem Plan ist nicht verfügbar

Prüfe, ob das aktive Profil für die verknüpfte Veranstaltung angemeldet ist. Prüfe **Eintrag öffnen** und die gewünschte Aktion im Plan oder in der Liste. Wenn die Freigabe aus der Veranstaltung kommen soll, prüfe die Auswahl für die aktuelle Verknüpfung und konkretere Einstellungen.

### Ein Organisator kann die Veranstaltungsverwaltung nicht öffnen

Prüfe **Eintrag öffnen** und **Zuweisungen anderer verwalten** unter **Nutzen**. Die Rechte zum Ändern von Freigaben oder Veranstaltungseigenschaften sind vom Zugang zur Verwaltung getrennt.

### Eine Person steht unter Zugriff, kann die Aufgabe aber nicht ausführen

Die Auswahl einer Person oder die Gruppenmitgliedschaft legt noch keine Berechtigung fest. Prüfe die wirksame Berechtigung für die Aktion, den nötigen Zugriff auf den Eintrag oder die Informationen und weitere Voraussetzungen wie eine Anmeldung.

### Ein Gast fehlt in der Profilsuche

**Profile suchen** findet Profile aus vollständigen Konten. Wenn das Gastprofil bereits unter **Zugriff** angezeigt wird und du die nötigen Rechte hast, kannst du die vorhandenen Einstellungen bearbeiten. Für Gastprofile im Allgemeinen nutze **Gäste**. Wenn der Abschnitt **Berechtigungslinks** verfügbar ist, kannst du bestimmte Berechtigungen anbieten. Empfänger können sie prüfen und mit dem vorgesehenen Profil ausdrücklich annehmen.

---

**Weitere Anleitungen**

- [Erste Schritte](GETTING_STARTED.md)
- [Deine Übersicht](DASHBOARD.md)
- [Veranstaltungen](EVENTS.md)
- [Aktivitätenpläne](ACTIVITY_PLANS.md)
- [Packlisten](PACKING_LISTS.md)
- [Fahrtenlisten](DRIVERS_LISTS.md)
- [Umfragen](SURVEYS.md)
