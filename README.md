<p align="center"><img src="assets/logo.svg" width="96" height="96" alt="Circuit Diagrams Logo"></p>

# Circuit Diagrams – Obsidian-Plugin

Erstellt elektrische Schaltpläne direkt in deinen Notizen: ein interaktiver
SVG-Editor, eingebettet über einen ` ```circuit ` Code-Block.

## Bauteile

Batterie, Gleichspannungsquelle, Widerstand, Kondensator, Spule, LED, Diode,
Schalter, Lampe, Amperemeter, Voltmeter, Erde (Ground).

## Bedienung

1. Mit dem Befehl **„Schaltplan einfügen“** (Cmd/Ctrl+P) einen neuen,
   leeren Schaltplan an der Cursorposition einfügen.
2. In der Vorschau (Reading View oder Live Preview außerhalb des Cursors)
   erscheint der Editor mit einer Werkzeugleiste.
3. Bauteil in der Werkzeugleiste anklicken, dann auf die Zeichenfläche
   klicken, um es zu platzieren (Werkzeug bleibt aktiv für mehrere
   Platzierungen, **Esc** zum Beenden).
4. Bauteile per Drag & Drop verschieben (am Grid ausgerichtet).
5. Verbindungen ziehen: von einem Anschlusspunkt (kleiner Kreis an den
   Bauteil-Enden) zu einem anderen ziehen.
6. Bauteil/Kabel anklicken zum Auswählen, dann **⟳ Drehen**, **✎ Label**
   oder **🗑 Löschen** (auch per Taste `r`, `Entf`).
7. Doppelklick auf ein Bauteil öffnet die Label-Eingabe direkt.
8. Zusätzlich zu den Bauteilen gibt es Zeichenwerkzeuge (**→ Pfeil**,
   **— Linie**, **✎ Freihand**) für freie Markierungen auf der Fläche, z. B.
   um Stromrichtungen oder Notizen einzuzeichnen. Ziehen zum Zeichnen,
   anklicken zum Auswählen, Farbe über den Farbwähler ändern.

Alle Änderungen werden automatisch als JSON in den Code-Block der Notiz
zurückgeschrieben – der Schaltplan ist also reiner Markdown-Text und
funktioniert mit Sync/Git wie jede andere Notiz.

## Installation (manuell)

1. Repository bauen: `npm install && npm run build`.
2. `manifest.json`, `main.js` und `styles.css` in
   `<Vault>/.obsidian/plugins/circuit-diagrams/` kopieren.
3. In Obsidian unter *Einstellungen → Community-Plugins* das Plugin
   aktivieren.

## Entwicklung

```bash
npm install
npm run dev
```

`npm run dev` startet esbuild im Watch-Modus und baut `main.js` bei jeder
Änderung neu.
