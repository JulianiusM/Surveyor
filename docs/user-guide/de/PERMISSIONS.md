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

Veranstaltungen, Aktivitätenpläne, Packlisten und Fahrtenlisten haben unter **Zugriff** dieselbe Auswahl für Aufgaben und Aktionen. Welche Aktionen angeboten werden, hängt vom jeweiligen Eintrag ab. Gespeicherte Einstellungen können auch einsehbar sein, wenn du sie nicht ändern kannst.

### Beim Erstellen oder Duplizieren

1. Klappe im Formular **Zugriff** auf und wähle, für wen die Einstellung gilt.
2. Wähle eine Aufgabe wie **Öffnen und ansehen** oder **Teilnehmen** und danach die gewünschte Aktion. Mit **Diese Seite öffnen** legst du zum Beispiel fest, wer die Seite öffnen darf. Wähle den Wert unter **Dürfen sie das selbst tun?**.
3. Sende das Formular ab, um den neuen Eintrag und seine Berechtigungen gemeinsam zu speichern. Beim Zuklappen bleibt dein Entwurf erhalten. Prüfe vor dem Teilen einer Kopie die Einstellungen für den neuen Eintrag.

Mit **Person suchen**, **Person auswählen** und **Person hinzufügen** kannst du jemanden mit einem Konto einbeziehen. Mit **Gruppe erstellen**, **Name** und **Mitglied hinzufügen** kannst du schon vorher eine Gruppe vorbereiten.

### Nach dem Erstellen

1. Öffne den Eintrag und wähle **Entitätseinstellungen**. Wenn der Dialog mehrere Bereiche zeigt, wähle **Zugriff**.
2. Öffne **Zielgruppen**, **Gruppen** oder **Personen** und wähle, für wen die Einstellung gilt. Wähle eine Aufgabe und danach die Aktion, für die du etwas ändern möchtest.
3. Wähle unten im Dialog **Änderungen prüfen**, prüfe die Auswirkungen und wähle dann **Speichern**. Mit **Zurück zu den Änderungen** gelangst du wieder zum Entwurf. Wenn sich die Einstellungen inzwischen geändert haben, löse den Konflikt und prüfe deine Änderungen erneut.

Du brauchst die Berechtigung, den Eintrag zu öffnen, bevor du seine Zugriffseinstellungen verwalten kannst.

## Eine Zielgruppe einstellen

Öffne **Zielgruppen** und wähle die gewünschte Zielgruppe aus. Wähle eine Aufgabe und eine Aktion. Unter **Dürfen sie das selbst tun?** legst du fest, was diese Personen selbst tun dürfen. Wenn sie über den Zugriff anderer entscheiden sollen, klappe **Dürfen sie den Zugriff anderer darauf ändern?** für dieselbe Aktion auf.

| Auswahl | Bedeutung für die ausgewählte Einstellung |
|---|---|
| **Erlaubt** | Diese Einstellung gewährt die Berechtigung. |
| **Verweigern** | Diese Einstellung verweigert die Berechtigung ausdrücklich. |
| **Hier keine Festlegung** | Andere zutreffende Einstellungen können den Zugriff erlauben oder verwehren. |

Unter **Hier gespeicherte Einstellungen** siehst du alle gespeicherten Erlaubnisse und Verweigerungen für die gewählte Zielgruppe, Gruppe oder Person. Andere Einstellungen können den Zugriff einer Person beeinflussen. **Meinen eigenen Zugriff prüfen** zeigt die aktuellen Ergebnisse für dein aktives Profil zusammen mit den verfügbaren Quellen.

Beim Wechsel zwischen Zielgruppen, Personen und Gruppen bleiben ungespeicherte Änderungen erhalten. Öffne **Änderungen im Entwurf** und wähle die Schaltfläche der Zielgruppe, Person, Gruppe oder Aktion, um zu den jeweiligen Einstellungen zurückzukehren. Änderungen an einer Zielgruppe lassen gespeicherte Anmeldungen, Zuordnungen und Rechnungen bestehen.

Öffne **Mehrere Einstellungen zusammen ändern**. Mit **Mehrere Einstellungen gezielt bearbeiten** änderst du einzelne Zeilen in der Tabelle. Unter **Alle bearbeitbaren Einstellungen unten setzen auf** kannst du einen Wert für alle bearbeitbaren Zeilen der gewählten Zuständigkeit auswählen und mit **Für alle unten übernehmen** anwenden. Nur lesbare Zeilen behalten ihren Wert. **Übliche Einstellungen auswählen** zeigt vor der Übernahme eine Vorschau der festen Auswahl. Prüfe und speichere den fertigen Entwurf.

## Rechte für eine Person oder Gruppe festlegen

Öffne **Personen** und nutze **Person mit Einstellungen suchen**, um jemanden mit gespeicherten Einstellungen zu finden. Um jemanden hinzuzufügen, wähle **Person hinzufügen**, gib unter **Person suchen** einen Suchbegriff ein und wähle den passenden Treffer. Vergleiche den Namen und den Benutzernamen. Bei gleich aussehenden Treffern kannst du sie anhand der angezeigten Kennung unterscheiden. Lege fest, was die Person tun darf, wähle **Änderungen prüfen** und danach **Speichern**. **Wirksame Berechtigungen für dieses Profil** prüft den gespeicherten Zugriff und zeigt die Ergebnisse zusammen an. Wähle die Schaltfläche erneut, um das Ergebnis zuzuklappen.

Öffne **Gruppen** und wähle eine Gruppe, um ihre Einstellungen und die Mitgliederzahl zu sehen. Wenn du die Gruppe verwalten darfst, öffnet **Gruppe bearbeiten** die Mitgliederliste. Wähle **Mitglied hinzufügen** und das gewünschte Profil aus den Suchergebnissen oder nutze **Mitglied entfernen**. Für eine neue Gruppe wähle **Gruppe erstellen**, fülle **Name** aus und lege Mitglieder und Berechtigungen fest. Prüfe und speichere die Änderungen. Um die Einstellungen für ein einzelnes Profil zu entfernen, öffne **Personen** und wähle **Person entfernen**. Andere Einstellungen können weiterhin Zugriff gewähren.

Öffne **Berechtigungslinks** und wähle **Link erstellen**. Wähle eine Aktion und markiere, was die Empfänger damit tun dürfen. Wähle dann **Berechtigung hinzufügen**. Die hinzugefügten Einstellungen bleiben beim Wechsel der Aktion im Entwurf. Lege bei Bedarf die Anzahl der Nutzungen und das Ablaufdatum fest und wähle **Link erstellen**. Mit **Entwurf verwerfen** entfernst du dein vorbereitetes Angebot. Beim gespeicherten Angebot kannst du **Link kopieren** wählen. Empfänger prüfen das Angebot und bestätigen es mit dem gewählten Profil. Um weitere Annahmen zu stoppen, wähle **Link-Einstellungen bearbeiten**, dann **Link deaktivieren** und bestätige die Auswahl. Bereits angenommene Berechtigungen bleiben bestehen.

## Für wen gilt welche Einstellung?

| Eintrag unter **Zugriff** | Für wen er gilt |
|---|---|
| **Alle** | Alle, die die Seite besuchen, auch ohne Anmeldung. |
| **Alle Eingeloggten** | Personen, die sich als Gast oder mit einem Konto angemeldet haben. |
| **Als Gast eingeloggt** | Personen, die sich als Gast angemeldet haben. |
| **Mit Konto eingeloggt** | Personen, die sich mit einem Konto angemeldet haben. |
| **Angemeldete Teilnehmende** | Personen mit Veranstaltungsanmeldung. Bei einem verknüpften Plan oder einer Liste kann die Anmeldung für die verknüpfte Veranstaltung maßgeblich sein. |
| Eine Person oder Gruppe mit Namen | Das ausgewählte Profil oder die tatsächlichen Mitglieder der Gruppe. |

Maßgeblich ist das aktive Profil. Ein anderes Profil kann auch im selben Konto andere Rechte haben, etwa als verantwortliches Profil, Gruppenmitglied oder angemeldeter Teilnehmer.

## Wie das wirksame Ergebnis entsteht

1. Eine gezieltere ausdrückliche Einstellung hat in der Regel Vorrang. **Alle** ist die allgemeinste Zielgruppe, gefolgt von **Alle Eingeloggten**. Gäste und Personen mit Konto stehen auf derselben Stufe. **Angemeldete Teilnehmende** stehen danach. Eine zutreffende Gruppen- oder persönliche Einstellung kann Vorrang haben.
2. Widersprechen sich zwei zutreffende Gruppen im selben Eintrag, gilt auf dieser Ebene **Verweigern**. Bei verknüpften Einträgen können auch Einstellungen der Veranstaltung gelten.
3. **Hier keine Festlegung** lässt andere Einstellungen wirksam. Wenn keine davon den Zugriff erlaubt, bleibt er gesperrt. Hebst du eine Verweigerung auf, kann eine andere Einstellung den Zugriff wieder erlauben.
4. Das verantwortliche Profil behält seinen geschützten Zugriff. Freigaben übertragen die Verantwortung für den Eintrag nicht.

### Beispiel für den Vorrang einer persönlichen Einstellung

Du erlaubst angemeldeten Personen, eine Packliste zu öffnen. Für Alex wählst du bei **Diese Seite öffnen** den Wert **Verweigern**. Mit diesem Profil kann Alex die Liste nicht öffnen. Dürfen **Alle** die Seite öffnen, bleibt sie für Personen ohne Anmeldung öffentlich. Um den öffentlichen Zugriff einzuschränken, ändere die Einstellung für **Alle**.

## Eine passende Freigabe wählen

| Ziel | Anleitung |
|---|---|
| Einen Eintrag öffentlich zugänglich machen | [Offene Zusammenarbeit](#normal-open-collaboration) |
| Ein Profil aus einem vollständigen Konto voraussetzen | [Nur Profile vollständiger Konten](#full-account-profiles-only) |
| Einen verknüpften Eintrag für angemeldete Personen freigeben | [Angemeldete Teilnehmende](#registered-event-participants-only) |
| Eine bestimmte Aufgabe übertragen | [Aufgaben einzeln übertragen](#delegate-a-limited-organizer) |

## Beispiele für Freigaben

### Offene Zusammenarbeit

Wähle **Öffnen und ansehen** und erlaube **Diese Seite öffnen** für **Alle**, wenn auch Personen ohne Anmeldung die Seite öffnen sollen. Erlaube Aktionen, für die eine Anmeldung nötig ist, für die vorgesehene Zielgruppe. Prüfe die Freigabe mit einem Profil ohne geschützten Zugriff.

### Nur Profile vollständiger Konten

Erlaube **Diese Seite öffnen** für **Mit Konto eingeloggt**. Wähle **Verweigern** für **Alle**, um öffentlichen Zugriff zu sperren, und für **Als Gast eingeloggt**, um den Zugriff auf Ebene der Gastzielgruppe zu sperren. Prüfe konkretere und geerbte Einstellungen, die Gästen den Zugriff noch erlauben könnten. Teste ohne Anmeldung, als Gast und mit einem Konto.

### Angemeldete Teilnehmende

Verknüpfe den Plan oder die Liste mit der Veranstaltung. Erlaube **Diese Seite öffnen** für **Teilnehmende**. Prüfe, ob allgemeinere Zielgruppen oder andere Einstellungen den Zugriff ebenfalls erlauben. Teste mit einer Person, die für die Veranstaltung angemeldet ist, und mit einer Person ohne Anmeldung zur Veranstaltung.

### Teilnahme mit Lesezugriff

Erlaube **Diese Seite öffnen** für die gewünschte Zielgruppe und prüfe, welche Informationen du zusätzlich freigeben willst. Prüfe, was diese Personen hinzufügen, bearbeiten oder entfernen dürfen. Andere Einstellungen für eine Person oder Gruppe können diese Aktionen weiterhin erlauben.

### Teilnehmende dürfen Einträge hinzufügen

Erlaube **Diese Seite öffnen** für die gewünschte Zielgruppe. Wähle dann **Teilnehmen** und erlaube **Einträge hinzufügen**, wenn der Eintrag dies anbietet. Bearbeiten und Koordinieren kannst du gesondert erlauben. Zum Hinzufügen müssen sich die Personen anmelden.

### Aufgaben einzeln übertragen

Erlaube der Person **Diese Seite öffnen** und wähle die Aktionen und Informationen, die sie für ihre Aufgabe braucht. Für den Zugang zur **Veranstaltungsverwaltung** ist zum Beispiel **Zuweisungen anderer verwalten** maßgeblich. Für Daten zu Teilnehmenden, Anwesenheit, Kontakten und Ernährung gelten jeweils eigene Berechtigungen. **Veranstaltung konfigurieren** kann auch den Organisatorzugriff auf die Finanzen der Veranstaltung erlauben. Lies dazu [Rechnungspools](INVOICE_POOLS.md), bevor du diese Aufgabe überträgst.

### Bearbeiten oder Verknüpfen übertragen

Für Titeländerungen erlaube **Diese Seite öffnen**. Wähle dann **Einstellungen ändern** und **Den Titel ändern**. Wer die Beschreibung ändern soll, muss sie auch sehen dürfen.

Zum Verknüpfen nutze **Verknüpfungen mit Veranstaltungen sehen** und **Verknüpfungen mit Veranstaltungen verwalten**. Plan oder Liste und Veranstaltung haben jeweils eigene Voraussetzungen für die konkrete Änderung. Öffne **Verknüpfte Veranstaltung**, wähle die Veranstaltung aus, wähle **Berechtigungsänderungen prüfen** und dann **Veranstaltungsverknüpfung speichern**. Die Auswahl erklärt [Eine Veranstaltung auswählen](EVENTS.md#choose-an-event).

### Mehrere Zuständigkeiten sicher übertragen

Beginne mit dem, was die Person selbst tun muss. Wenn sie auch für andere entscheiden soll, klappe für die jeweilige Aktion **Dürfen sie den Zugriff anderer darauf ändern?** auf und lege fest, welche Entscheidungen sie treffen darf. Das verantwortliche Profil behält seinen geschützten Zugriff und die ihm vorbehaltenen Aktionen.

## Nutzen, Teilen, Ernennen und Weitergeben

| Auswahl unter Zugriff | Was eine Erlaubnis ermöglicht |
|---|---|
| **Dürfen sie das selbst tun?** | Die gewählte Aktion ausführen oder die Informationen sehen, wenn die weiteren Voraussetzungen erfüllt sind. Das ist **Nutzen**. |
| **Dürfen sie anderen erlauben, das zu tun?** | Anderen erlauben oder verwehren, das zu tun. Das ist **Teilen**. |
| **Dürfen sie bestimmen, wer darüber entscheidet?** | Bestimmen, wer es anderen erlauben oder verwehren darf. Das ist **Ernennen**. |
| **Dürfen sie bestimmen, wer diese Entscheider auswählt?** | Bestimmen, wer Entscheider auswählt, und diese Befugnis weitergeben. Das ist **Weitergeben**. |

Wer im Auftrag des verantwortlichen Profils Zugriff für andere ändert, muss die Aktion selbst ausführen dürfen und die passende Entscheidung treffen dürfen. Jede Wahl gilt für die ausgewählte Aktion.

## Startwerte

### Anfängliche Auswahl

Beim Erstellen zeigt **Zugriff** die verfügbaren Startwerte. Wenn **Kein Startwert** angezeigt wird, kannst du selbst einen Wert festlegen. Mit **Erben** überlässt du die Entscheidung ausdrücklich anderen zutreffenden Einstellungen. Auch eine Kopie beginnt mit den Einstellungen für einen neuen Eintrag. Prüfe diese vor dem Teilen.

## Berechtigungen aus einer verknüpften Veranstaltung

Ein Aktivitätenplan, eine Packliste oder eine Fahrtenliste kann ausgewählte Berechtigungen aus der verknüpften Veranstaltung übernehmen. Öffne unter **Zugriff** den Bereich **Von einer verknüpften Veranstaltung**. Wähle eine Aktion und lege fest, welche Rechte übernommen werden. Prüfe die Änderungen und speichere sie. Bestimmte Verknüpfungsberechtigungen werden automatisch übernommen. Die Anmeldung zur Veranstaltung und andere Zugriffseinstellungen können weiterhin beeinflussen, was jemand tun darf.

Eine neue oder entfernte Verknüpfung kann ändern, wer über die Veranstaltung Zugriff erhält. Prüfe die Auswirkungen vor dem Bestätigen. Für den normalen Zugriff auf einen verknüpften Eintrag ist weiterhin dessen eigenes wirksames **Eintrag öffnen** maßgeblich.

## Eintrag öffnen und Aktionen ausführen

Mit **Eintrag öffnen** lässt sich der Eintrag öffnen. Viele Aktionen setzen zusätzlich eine eigene Berechtigung, ein Profil oder beispielsweise eine Anmeldung oder Zuordnung voraus. Für Beschreibungen, Angaben zu Teilnehmenden und Exportinhalte gelten getrennte Berechtigungen. Wer nicht eingeloggt ist und den Eintrag nicht öffnen darf, kann zur Anmeldung oder zum Gastzugang weitergeleitet werden. Anschließend braucht das aktive Profil die passenden Berechtigungen.

Wer einen Eintrag archivieren darf, kann deshalb noch nicht die Veranstaltung wiederherstellen, durch die er archiviert ist. **Für mich ausblenden** und **Für mich einblenden** wirken nur in deiner Übersicht. Siehe [Deine Übersicht](DASHBOARD.md#hide-or-show-an-item-only-for-yourself).

## Probleme lösen

### Der Zugriff bleibt trotz Erben bestehen

**Hier keine Festlegung** hebt die gewählte Einstellung auf. Der Zugriff kann weiterhin über eine andere Zielgruppe, Gruppe, persönliche Einstellung oder die verknüpfte Veranstaltung erlaubt sein. Prüfe den gespeicherten Zugriff.

### Die Quelle des verbleibenden Zugriffs finden

Prüfe zuerst, welches Profil du verwendest. Vergleiche unter **Zugriff** die Wahl für die Aktion mit dem gespeicherten Ergebnis unter **Meinen eigenen Zugriff prüfen**. Um den gespeicherten Zugriff einer anderen Person einzusehen, wähle sie unter **Personen** und nutze **Wirksame Berechtigungen für dieses Profil**, wenn die Aktion verfügbar ist. Prüfe die zugehörigen Zielgruppen, Gruppen und die verknüpfte Veranstaltung. Für den öffentlichen Zugriff prüfe **Alle** und öffne den Link in einem Browser ohne Anmeldung.

### Ein Profil aus einem vollständigen Konto scheint ein Gastrecht zu haben

**Als Gast eingeloggt** gilt für Personen, die sich als Gast angemeldet haben. Prüfe **Alle Eingeloggten** und **Alle**, denn beide gelten auch für Personen mit Konto. Prüfe anschließend konkretere Einstellungen.

### Eine Aktion in einer verknüpften Liste oder einem Plan ist nicht verfügbar

Prüfe, ob das aktive Profil für die verknüpfte Veranstaltung angemeldet ist. Prüfe **Diese Seite öffnen** und die gewünschte Aktion im Plan oder in der Liste. Wenn die Freigabe aus der Veranstaltung kommen soll, prüfe die Auswahl für die aktuelle Verknüpfung und konkretere Einstellungen.

### Ein Organisator kann die Veranstaltungsverwaltung nicht öffnen

Prüfe **Diese Seite öffnen**. Wähle **Die Arbeit organisieren** und prüfe **Zuweisungen anderer verwalten**. Der Zugang zur Verwaltung hat eine eigene Voraussetzung.

### Eine Person steht unter Zugriff, kann die Aufgabe aber nicht ausführen

Die Auswahl einer Person oder die Gruppenmitgliedschaft legt noch keine Berechtigung fest. Prüfe die wirksame Berechtigung für die Aktion, den nötigen Zugriff auf den Eintrag oder die Informationen und weitere Voraussetzungen wie eine Anmeldung.

### Ein Gast fehlt in der Profilsuche

**Person suchen** findet Personen mit einem Konto. Wenn der Gast bereits unter **Personen** erscheint und du die nötigen Rechte hast, kannst du seine Einstellungen bearbeiten. Für Gäste im Allgemeinen wähle **Als Gast eingeloggt** unter **Zielgruppen**. Mit **Berechtigungslinks** kannst du Zugriff anbieten, den die Empfänger prüfen und annehmen können.

---

**Weitere Anleitungen**

- [Erste Schritte](GETTING_STARTED.md)
- [Deine Übersicht](DASHBOARD.md)
- [Veranstaltungen](EVENTS.md)
- [Aktivitätenpläne](ACTIVITY_PLANS.md)
- [Packlisten](PACKING_LISTS.md)
- [Fahrtenlisten](DRIVERS_LISTS.md)
- [Umfragen](SURVEYS.md)
