import { ComponentType, TerminalName } from "./types";

const SVG_NS = "http://www.w3.org/2000/svg";

export interface ComponentDef {
	type: ComponentType;
	label: string;
	/** Half-width of the terminal span (terminals sit at -halfSpan,0 and +halfSpan,0 locally) */
	halfSpan: number;
	/** true if the component only has terminal "a" (e.g. ground) */
	singleTerminal?: boolean;
}

export const COMPONENT_DEFS: ComponentDef[] = [
	{ type: "battery", label: "Batterie", halfSpan: 40 },
	{ type: "dcSource", label: "Gleichspannungsquelle", halfSpan: 40 },
	{ type: "resistor", label: "Widerstand", halfSpan: 40 },
	{ type: "capacitor", label: "Kondensator", halfSpan: 40 },
	{ type: "inductor", label: "Spule", halfSpan: 40 },
	{ type: "led", label: "LED", halfSpan: 40 },
	{ type: "diode", label: "Diode", halfSpan: 40 },
	{ type: "switch", label: "Schalter", halfSpan: 40 },
	{ type: "bulb", label: "Lampe", halfSpan: 40 },
	{ type: "ammeter", label: "Amperemeter", halfSpan: 40 },
	{ type: "voltmeter", label: "Voltmeter", halfSpan: 40 },
	{ type: "ground", label: "Erde", halfSpan: 20, singleTerminal: true },
	{ type: "node", label: "Knoten", halfSpan: 0 },
];

export function getComponentDef(type: ComponentType): ComponentDef {
	const def = COMPONENT_DEFS.find((d) => d.type === type);
	if (!def) throw new Error(`Unknown component type ${type}`);
	return def;
}

/** Local (unrotated) terminal position relative to the component's center. */
export function getLocalTerminalPos(type: ComponentType, terminal: TerminalName): { x: number; y: number } {
	const def = getComponentDef(type);
	if (type === "ground") return { x: 0, y: -20 };
	if (type === "node") return { x: 0, y: 0 };
	return terminal === "a" ? { x: -def.halfSpan, y: 0 } : { x: def.halfSpan, y: 0 };
}

function el(tag: string, attrs: Record<string, string | number>): SVGElement {
	const e = document.createElementNS(SVG_NS, tag);
	for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
	return e;
}

function line(x1: number, y1: number, x2: number, y2: number) {
	return el("line", { x1, y1, x2, y2, stroke: "currentColor", "stroke-width": 2 });
}

/** Appends the symbol's body (NOT including lead wires to the terminal span edges) to the group. */
export function drawComponentSymbol(g: SVGGElement, type: ComponentType) {
	switch (type) {
		case "battery": {
			g.appendChild(line(-40, 0, -8, 0));
			g.appendChild(line(8, 0, 40, 0));
			g.appendChild(el("line", { x1: -8, y1: -16, x2: -8, y2: 16, stroke: "currentColor", "stroke-width": 3 }));
			g.appendChild(el("line", { x1: 8, y1: -9, x2: 8, y2: 9, stroke: "currentColor", "stroke-width": 1.5 }));
			g.appendChild(el("text", { x: -8, y: -22, "font-size": 11, "text-anchor": "middle", fill: "currentColor" })).textContent = "+";
			break;
		}
		case "dcSource": {
			g.appendChild(line(-40, 0, -8, 0));
			g.appendChild(line(8, 0, 40, 0));
			// short, thick bar = negative terminal
			g.appendChild(el("line", { x1: -8, y1: -9, x2: -8, y2: 9, stroke: "currentColor", "stroke-width": 3 }));
			// long, thin bar = positive terminal
			g.appendChild(el("line", { x1: 8, y1: -16, x2: 8, y2: 16, stroke: "currentColor", "stroke-width": 1.5 }));
			const minus = el("text", {
				x: -8,
				y: -16,
				"font-size": 13,
				"text-anchor": "middle",
				fill: "currentColor",
				"font-family": "sans-serif",
			});
			minus.textContent = "–";
			g.appendChild(minus);
			const plus = el("text", {
				x: 8,
				y: -22,
				"font-size": 13,
				"text-anchor": "middle",
				fill: "currentColor",
				"font-family": "sans-serif",
			});
			plus.textContent = "+";
			g.appendChild(plus);
			break;
		}
		case "resistor": {
			g.appendChild(line(-40, 0, -24, 0));
			g.appendChild(line(24, 0, 40, 0));
			g.appendChild(
				el("rect", {
					x: -24,
					y: -10,
					width: 48,
					height: 20,
					fill: "none",
					stroke: "currentColor",
					"stroke-width": 2,
				})
			);
			break;
		}
		case "capacitor": {
			g.appendChild(line(-40, 0, -6, 0));
			g.appendChild(line(6, 0, 40, 0));
			g.appendChild(el("line", { x1: -6, y1: -16, x2: -6, y2: 16, stroke: "currentColor", "stroke-width": 2.5 }));
			g.appendChild(el("line", { x1: 6, y1: -16, x2: 6, y2: 16, stroke: "currentColor", "stroke-width": 2.5 }));
			break;
		}
		case "inductor": {
			g.appendChild(line(-40, 0, -24, 0));
			g.appendChild(line(24, 0, 40, 0));
			for (let i = 0; i < 4; i++) {
				const cx = -24 + i * 12 + 6;
				const arc = el("path", {
					d: `M ${cx - 6} 0 A 6 10 0 1 1 ${cx + 6} 0`,
					fill: "none",
					stroke: "currentColor",
					"stroke-width": 2,
				});
				g.appendChild(arc);
			}
			break;
		}
		case "led":
		case "diode": {
			g.appendChild(line(-40, 0, -10, 0));
			g.appendChild(line(10, 0, 40, 0));
			g.appendChild(
				el("polygon", {
					points: "-10,-12 -10,12 10,0",
					fill: "none",
					stroke: "currentColor",
					"stroke-width": 2,
				})
			);
			g.appendChild(el("line", { x1: 10, y1: -12, x2: 10, y2: 12, stroke: "currentColor", "stroke-width": 2 }));
			if (type === "led") {
				for (const dx of [0, 7]) {
					g.appendChild(
						el("path", {
							d: `M ${14 + dx} -14 L ${20 + dx} -20 M ${17 + dx} -9 L ${23 + dx} -15`,
							stroke: "currentColor",
							"stroke-width": 1.5,
							fill: "none",
						})
					);
				}
			}
			break;
		}
		case "switch": {
			g.appendChild(line(-40, 0, -16, 0));
			g.appendChild(line(16, 0, 40, 0));
			g.appendChild(el("circle", { cx: -16, cy: 0, r: 3, fill: "currentColor" }));
			g.appendChild(el("circle", { cx: 16, cy: 0, r: 3, fill: "currentColor" }));
			g.appendChild(line(-16, 0, 14, -16));
			break;
		}
		case "bulb": {
			g.appendChild(line(-40, 0, -14, 0));
			g.appendChild(line(14, 0, 40, 0));
			g.appendChild(el("circle", { cx: 0, cy: 0, r: 14, fill: "none", stroke: "currentColor", "stroke-width": 2 }));
			g.appendChild(
				el("path", {
					d: "M -8,-8 L 8,8 M -8,8 L 8,-8",
					stroke: "currentColor",
					"stroke-width": 2,
				})
			);
			break;
		}
		case "ammeter":
		case "voltmeter": {
			g.appendChild(line(-40, 0, -14, 0));
			g.appendChild(line(14, 0, 40, 0));
			g.appendChild(el("circle", { cx: 0, cy: 0, r: 14, fill: "none", stroke: "currentColor", "stroke-width": 2 }));
			const t = el("text", {
				x: 0,
				y: 4,
				"font-size": 13,
				"text-anchor": "middle",
				fill: "currentColor",
				"font-family": "sans-serif",
			});
			t.textContent = type === "ammeter" ? "A" : "V";
			g.appendChild(t);
			break;
		}
		case "ground": {
			g.appendChild(line(0, -20, 0, 2));
			g.appendChild(line(-14, 2, 14, 2));
			g.appendChild(line(-9, 8, 9, 8));
			g.appendChild(line(-4, 14, 4, 14));
			break;
		}
		case "node": {
			g.appendChild(el("circle", { cx: 0, cy: 0, r: 4, fill: "currentColor" }));
			break;
		}
	}
}
