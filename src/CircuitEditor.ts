import { Annotation, AnnotationKind, CircuitComponent, CircuitData, ComponentType, TerminalName, Wire } from "./types";
import { COMPONENT_DEFS, drawComponentSymbol, getComponentDef, getLocalTerminalPos } from "./components";

const SVG_NS = "http://www.w3.org/2000/svg";
const CANVAS_W = 1400;
const CANVAS_H = 900;

function el<K extends keyof SVGElementTagNameMap>(
	tag: K,
	attrs: Record<string, string | number> = {}
): SVGElementTagNameMap[K] {
	const e = document.createElementNS(SVG_NS, tag) as SVGElementTagNameMap[K];
	for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
	return e;
}

function uid(): string {
	return Math.random().toString(36).slice(2, 10);
}

function rotatePoint(x: number, y: number, deg: number): { x: number; y: number } {
	const rad = (deg * Math.PI) / 180;
	const cos = Math.cos(rad);
	const sin = Math.sin(rad);
	return { x: x * cos - y * sin, y: x * sin + y * cos };
}

/**
 * Schematic wires are drawn with right angles only, never diagonals: a
 * horizontal run, a vertical run connecting at the midpoint x, then another
 * horizontal run. Collapses to a straight line automatically when the two
 * points already share an x or y.
 */
function orthogonalWirePoints(
	p1: { x: number; y: number },
	p2: { x: number; y: number },
	bendX?: number
): { x: number; y: number }[] {
	if (p1.x === p2.x || p1.y === p2.y) return [p1, p2];
	const midX = bendX ?? (p1.x + p2.x) / 2;
	return [p1, { x: midX, y: p1.y }, { x: midX, y: p2.y }, p2];
}

function pointsAttr(points: { x: number; y: number }[]): string {
	return points.map((p) => `${p.x},${p.y}`).join(" ");
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
	return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Triangle points for an arrowhead at `tip`, pointing away from `from`. */
function arrowheadPoints(from: { x: number; y: number }, tip: { x: number; y: number }, size = 12): string {
	const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
	const spread = Math.PI / 7;
	const back1 = { x: tip.x - size * Math.cos(angle - spread), y: tip.y - size * Math.sin(angle - spread) };
	const back2 = { x: tip.x - size * Math.cos(angle + spread), y: tip.y - size * Math.sin(angle + spread) };
	return pointsAttr([tip, back1, back2]);
}

export type CircuitSelection = { kind: "component" | "wire" | "annotation"; id: string } | null;

/**
 * Transient UI state (selection, active placing tool) that is NOT part of the
 * saved circuit data. Obsidian re-renders the whole code block (destroying
 * and recreating the CircuitEditor) whenever the underlying file changes -
 * which this editor itself triggers on every edit. Passing the same
 * `uiState` object back in on the next render lets selection/tool survive
 * that remount instead of resetting on every action.
 */
export interface CircuitUIState {
	placing: ComponentType | null;
	drawingTool: AnnotationKind | null;
	selected: CircuitSelection;
}

export function createCircuitUIState(): CircuitUIState {
	return { placing: null, drawingTool: null, selected: null };
}

export interface CircuitEditorOptions {
	readOnly?: boolean;
	uiState?: CircuitUIState;
	/**
	 * Asks the user for a new label, returning null if they cancel. Obsidian
	 * runs inside Electron, where `window.prompt` is not implemented (it
	 * returns immediately without showing anything), so the host app must
	 * supply a real prompt (e.g. an Obsidian Modal) here.
	 */
	requestLabel?: (current: string) => Promise<string | null>;
}

/**
 * Interactive SVG editor for building electrical circuit diagrams.
 * Mutates the given CircuitData in place and calls onChange after
 * every discrete, undo-worthy action (not on every pointer move).
 */
export class CircuitEditor {
	private container: HTMLElement;
	private data: CircuitData;
	private onChange: (data: CircuitData) => void;
	private readOnly: boolean;
	private uiState: CircuitUIState;
	private requestLabel: (current: string) => Promise<string | null>;

	private root: HTMLElement;
	private svg: SVGSVGElement;
	private toolbar: HTMLElement;
	private colorInput: HTMLInputElement | null = null;

	private dragging: { id: string; offsetX: number; offsetY: number } | null = null;
	private wireDraft: { from: { componentId: string; terminal: TerminalName }; x: number; y: number } | null = null;
	private bendDragging: { wireId: string } | null = null;
	private annotationDraft: { kind: AnnotationKind; points: { x: number; y: number }[] } | null = null;

	constructor(container: HTMLElement, data: CircuitData, onChange: (data: CircuitData) => void, options: CircuitEditorOptions = {}) {
		this.container = container;
		this.data = data;
		this.onChange = onChange;
		this.readOnly = !!options.readOnly;
		this.uiState = options.uiState ?? createCircuitUIState();
		this.requestLabel = options.requestLabel ?? (async (current) => window.prompt("Label für dieses Bauteil:", current));

		this.root = this.container.createDiv({ cls: "circuit-editor" });
		this.toolbar = this.root.createDiv({ cls: "circuit-toolbar" });
		this.svg = el("svg", {
			viewBox: `0 0 ${CANVAS_W} ${CANVAS_H}`,
			class: "circuit-canvas",
		});
		this.svg.setAttribute("tabindex", "0");
		this.root.appendChild(this.svg);

		if (!this.readOnly) {
			this.buildToolbar();
			this.bindEvents();
		} else {
			this.root.addClass("circuit-readonly");
		}

		this.render();
	}

	destroy() {
		this.root.remove();
	}

	// ---------------------------------------------------------------- toolbar

	private buildToolbar() {
		const paletteGroup = this.toolbar.createDiv({ cls: "circuit-toolbar-group" });
		for (const def of COMPONENT_DEFS) {
			if (def.type === "node") continue;
			const btn = paletteGroup.createEl("button", { cls: "circuit-tool-btn", text: def.label });
			btn.title = def.label;
			btn.addEventListener("click", () => {
				this.uiState.placing = this.uiState.placing === def.type ? null : def.type;
				this.uiState.drawingTool = null;
				this.uiState.selected = null;
				this.updateToolbarActiveState();
				this.render();
			});
			btn.dataset.type = def.type;
		}

		const drawGroup = this.toolbar.createDiv({ cls: "circuit-toolbar-group" });
		const drawTools: { kind: AnnotationKind; label: string }[] = [
			{ kind: "arrow", label: "→ Pfeil" },
			{ kind: "line", label: "— Linie" },
			{ kind: "freehand", label: "✎ Freihand" },
		];
		for (const tool of drawTools) {
			const btn = drawGroup.createEl("button", { cls: "circuit-tool-btn", text: tool.label });
			btn.title = tool.label;
			btn.addEventListener("click", () => {
				this.uiState.drawingTool = this.uiState.drawingTool === tool.kind ? null : tool.kind;
				this.uiState.placing = null;
				this.uiState.selected = null;
				this.updateToolbarActiveState();
				this.render();
			});
			btn.dataset.drawTool = tool.kind;
		}

		const actionGroup = this.toolbar.createDiv({ cls: "circuit-toolbar-group" });

		const rotateBtn = actionGroup.createEl("button", { cls: "circuit-tool-btn", text: "⟳ Drehen" });
		rotateBtn.addEventListener("click", () => this.rotateSelected());

		const deleteBtn = actionGroup.createEl("button", { cls: "circuit-tool-btn", text: "🗑 Löschen" });
		deleteBtn.addEventListener("click", () => this.deleteSelected());

		const renameBtn = actionGroup.createEl("button", { cls: "circuit-tool-btn", text: "✎ Label" });
		renameBtn.addEventListener("click", () => this.renameSelected());

		const colorGroup = this.toolbar.createDiv({ cls: "circuit-toolbar-group circuit-color-group" });
		colorGroup.createSpan({ cls: "circuit-color-label", text: "Farbe" });
		const colorInput = colorGroup.createEl("input", { cls: "circuit-color-input" });
		colorInput.type = "color";
		colorInput.title = "Farbe ändern";
		colorInput.addEventListener("input", () => this.recolorSelected(colorInput.value));
		this.colorInput = colorInput;

		const colorResetBtn = colorGroup.createEl("button", { cls: "circuit-tool-btn", text: "Standard" });
		colorResetBtn.title = "Farbe zurücksetzen";
		colorResetBtn.addEventListener("click", () => this.recolorSelected(null));

		const clearBtn = actionGroup.createEl("button", { cls: "circuit-tool-btn circuit-tool-btn-danger", text: "Alles löschen" });
		clearBtn.addEventListener("click", () => {
			if (!confirm("Gesamten Schaltplan löschen?")) return;
			this.data.components = [];
			this.data.wires = [];
			this.data.annotations = [];
			this.uiState.selected = null;
			this.commit();
		});
	}

	private updateToolbarActiveState() {
		this.toolbar.querySelectorAll(".circuit-tool-btn").forEach((b) => b.removeClass("is-active"));
		if (this.uiState.placing) {
			const btn = this.toolbar.querySelector(`[data-type="${this.uiState.placing}"]`);
			btn?.addClass("is-active");
		}
		if (this.uiState.drawingTool) {
			const btn = this.toolbar.querySelector(`[data-draw-tool="${this.uiState.drawingTool}"]`);
			btn?.addClass("is-active");
		}

		if (this.colorInput) {
			const selected = this.uiState.selected;
			const colored: { color?: string } | null =
				selected?.kind === "wire"
					? this.data.wires.find((w) => w.id === selected.id) ?? null
					: selected?.kind === "annotation"
					? this.data.annotations.find((a) => a.id === selected.id) ?? null
					: null;
			this.colorInput.disabled = !colored;
			this.colorInput.value = colored?.color ?? "#8a8a8a";
		}
	}

	// ----------------------------------------------------------------- events

	private bindEvents() {
		this.svg.addEventListener("mousedown", (e) => this.onMouseDown(e));
		this.svg.addEventListener("mousemove", (e) => this.onMouseMove(e));
		window.addEventListener("mouseup", (e) => this.onMouseUp(e));
		this.svg.addEventListener("keydown", (e) => this.onKeyDown(e));
		this.svg.addEventListener("dblclick", (e) => {
			const target = this.hitComponent(e);
			if (target) void this.renameComponent(target.id);
		});
	}

	private svgPoint(e: MouseEvent): { x: number; y: number } {
		// Use the SVG's own screen CTM rather than a linear mapping of the
		// bounding rect: viewBox scaling can letterbox the content inside the
		// viewport (e.g. when the container's aspect ratio differs from
		// CANVAS_W/CANVAS_H), which a naive rect-based mapping gets wrong and
		// places new components away from the actual click position.
		const ctm = this.svg.getScreenCTM();
		if (!ctm) return { x: 0, y: 0 };
		const pt = this.svg.createSVGPoint();
		pt.x = e.clientX;
		pt.y = e.clientY;
		const transformed = pt.matrixTransform(ctm.inverse());
		return { x: transformed.x, y: transformed.y };
	}

	private snap(v: number): number {
		const grid = this.data.grid ?? 20;
		return Math.round(v / grid) * grid;
	}

	private hitComponent(e: MouseEvent): CircuitComponent | null {
		let node = e.target as Element | null;
		while (node && node !== this.svg) {
			const id = (node as SVGElement).dataset?.componentId;
			if (id) return this.data.components.find((c) => c.id === id) ?? null;
			node = node.parentElement;
		}
		return null;
	}

	private hitTerminal(e: MouseEvent): { componentId: string; terminal: TerminalName } | null {
		let node = e.target as Element | null;
		while (node && node !== this.svg) {
			const svgEl = node as SVGElement;
			if (svgEl.dataset?.terminal && svgEl.dataset?.componentId) {
				return { componentId: svgEl.dataset.componentId, terminal: svgEl.dataset.terminal as TerminalName };
			}
			node = node.parentElement;
		}
		return null;
	}

	private hitWire(e: MouseEvent): Wire | null {
		let node = e.target as Element | null;
		while (node && node !== this.svg) {
			const id = (node as SVGElement).dataset?.wireId;
			if (id) return this.data.wires.find((w) => w.id === id) ?? null;
			node = node.parentElement;
		}
		return null;
	}

	private hitBendHandle(e: MouseEvent): Wire | null {
		let node = e.target as Element | null;
		while (node && node !== this.svg) {
			const id = (node as SVGElement).dataset?.bendHandle;
			if (id) return this.data.wires.find((w) => w.id === id) ?? null;
			node = node.parentElement;
		}
		return null;
	}

	private hitAnnotation(e: MouseEvent): Annotation | null {
		let node = e.target as Element | null;
		while (node && node !== this.svg) {
			const id = (node as SVGElement).dataset?.annotationId;
			if (id) return this.data.annotations.find((a) => a.id === id) ?? null;
			node = node.parentElement;
		}
		return null;
	}

	private onMouseDown(e: MouseEvent) {
		if (this.readOnly) return;
		const p = this.svgPoint(e);

		if (this.uiState.drawingTool) {
			const kind = this.uiState.drawingTool;
			this.annotationDraft = { kind, points: kind === "freehand" ? [p] : [p, p] };
			this.render();
			return;
		}

		if (this.uiState.placing) {
			const type = this.uiState.placing;
			const comp: CircuitComponent = {
				id: uid(),
				type,
				x: this.snap(p.x),
				y: this.snap(p.y),
				rotation: 0,
			};
			this.data.components.push(comp);
			this.uiState.selected = { kind: "component", id: comp.id };
			this.commit();
			return;
		}

		const bendHandleWire = this.hitBendHandle(e);
		if (bendHandleWire) {
			this.uiState.selected = { kind: "wire", id: bendHandleWire.id };
			this.bendDragging = { wireId: bendHandleWire.id };
			this.render();
			return;
		}

		const terminal = this.hitTerminal(e);
		if (terminal) {
			this.wireDraft = { from: terminal, x: p.x, y: p.y };
			this.render();
			return;
		}

		const comp = this.hitComponent(e);
		if (comp) {
			this.uiState.selected = { kind: "component", id: comp.id };
			this.dragging = { id: comp.id, offsetX: p.x - comp.x, offsetY: p.y - comp.y };
			this.render();
			return;
		}

		const wire = this.hitWire(e);
		if (wire) {
			this.uiState.selected = { kind: "wire", id: wire.id };
			this.render();
			return;
		}

		const annotation = this.hitAnnotation(e);
		if (annotation) {
			this.uiState.selected = { kind: "annotation", id: annotation.id };
			this.render();
			return;
		}

		this.uiState.selected = null;
		this.render();
	}

	private onMouseMove(e: MouseEvent) {
		if (this.readOnly) return;
		const p = this.svgPoint(e);

		if (this.dragging) {
			const comp = this.data.components.find((c) => c.id === this.dragging!.id);
			if (comp) {
				comp.x = this.snap(p.x - this.dragging.offsetX);
				comp.y = this.snap(p.y - this.dragging.offsetY);
				this.render();
			}
			return;
		}

		if (this.bendDragging) {
			const wire = this.data.wires.find((w) => w.id === this.bendDragging!.wireId);
			if (wire) {
				wire.bendX = this.snap(p.x);
				this.render();
			}
			return;
		}

		if (this.wireDraft) {
			this.wireDraft.x = p.x;
			this.wireDraft.y = p.y;
			this.render();
			return;
		}

		if (this.annotationDraft) {
			const points = this.annotationDraft.points;
			if (this.annotationDraft.kind === "freehand") {
				// Only add a point once the cursor has moved far enough that
				// it won't just redraw the same pixel over and over.
				if (distance(points[points.length - 1], p) >= 4) points.push(p);
			} else {
				points[points.length - 1] = p;
			}
			this.render();
		}
	}

	private onMouseUp(e: MouseEvent) {
		if (this.readOnly) return;

		if (this.dragging) {
			this.dragging = null;
			this.commit();
			return;
		}

		if (this.bendDragging) {
			this.bendDragging = null;
			this.commit();
			return;
		}

		if (this.annotationDraft) {
			const draft = this.annotationDraft;
			this.annotationDraft = null;
			const isDegenerate =
				draft.points.length < 2 || (draft.kind !== "freehand" && distance(draft.points[0], draft.points[draft.points.length - 1]) < 4);
			if (!isDegenerate) {
				const annotation: Annotation = { id: uid(), kind: draft.kind, points: draft.points };
				this.data.annotations.push(annotation);
				this.uiState.selected = { kind: "annotation", id: annotation.id };
				this.commit();
				return;
			}
			this.render();
			return;
		}

		if (this.wireDraft) {
			const from = this.wireDraft.from;
			const target = this.hitTerminal(e);
			this.wireDraft = null;
			if (target && !(target.componentId === from.componentId && target.terminal === from.terminal)) {
				const exists = this.data.wires.some(
					(w) =>
						(w.from.componentId === from.componentId && w.from.terminal === from.terminal && w.to.componentId === target.componentId && w.to.terminal === target.terminal) ||
						(w.to.componentId === from.componentId && w.to.terminal === from.terminal && w.from.componentId === target.componentId && w.from.terminal === target.terminal)
				);
				if (!exists) {
					this.data.wires.push({ id: uid(), from, to: target });
					this.commit();
					return;
				}
			}
			this.render();
		}
	}

	private onKeyDown(e: KeyboardEvent) {
		if (this.readOnly) return;
		if (e.key === "Delete" || e.key === "Backspace") {
			e.preventDefault();
			this.deleteSelected();
		} else if (e.key.toLowerCase() === "r") {
			this.rotateSelected();
		} else if (e.key === "Escape") {
			this.uiState.placing = null;
			this.uiState.drawingTool = null;
			this.uiState.selected = null;
			this.annotationDraft = null;
			this.updateToolbarActiveState();
			this.render();
		}
	}

	// ---------------------------------------------------------------- actions

	private rotateSelected() {
		if (!this.uiState.selected || this.uiState.selected.kind !== "component") return;
		const comp = this.data.components.find((c) => c.id === this.uiState.selected!.id);
		if (!comp) return;
		comp.rotation = (comp.rotation + 90) % 360;
		this.commit();
	}

	private deleteSelected() {
		if (!this.uiState.selected) return;
		const id = this.uiState.selected.id;
		if (this.uiState.selected.kind === "component") {
			this.data.components = this.data.components.filter((c) => c.id !== id);
			this.data.wires = this.data.wires.filter((w) => w.from.componentId !== id && w.to.componentId !== id);
		} else if (this.uiState.selected.kind === "wire") {
			this.data.wires = this.data.wires.filter((w) => w.id !== id);
		} else {
			this.data.annotations = this.data.annotations.filter((a) => a.id !== id);
		}
		this.uiState.selected = null;
		this.commit();
	}

	private renameSelected() {
		if (!this.uiState.selected || this.uiState.selected.kind !== "component") return;
		void this.renameComponent(this.uiState.selected.id);
	}

	private async renameComponent(id: string) {
		const comp = this.data.components.find((c) => c.id === id);
		if (!comp) return;
		const next = await this.requestLabel(comp.label ?? "");
		if (next === null) return;
		comp.label = next.trim() || undefined;
		this.commit();
	}

	private recolorSelected(color: string | null) {
		if (!this.uiState.selected) return;
		const id = this.uiState.selected.id;
		const target =
			this.uiState.selected.kind === "wire"
				? this.data.wires.find((w) => w.id === id)
				: this.uiState.selected.kind === "annotation"
				? this.data.annotations.find((a) => a.id === id)
				: undefined;
		if (!target) return;
		target.color = color ?? undefined;
		this.commit();
	}

	private commit() {
		this.onChange(this.data);
		this.render();
	}

	// ---------------------------------------------------------------- render

	private getWorldTerminalPos(componentId: string, terminal: TerminalName): { x: number; y: number } {
		const comp = this.data.components.find((c) => c.id === componentId);
		if (!comp) return { x: 0, y: 0 };
		const local = getLocalTerminalPos(comp.type, terminal);
		const rotated = rotatePoint(local.x, local.y, comp.rotation);
		return { x: comp.x + rotated.x, y: comp.y + rotated.y };
	}

	private render() {
		this.svg.empty();
		this.updateToolbarActiveState();

		// grid
		const grid = this.data.grid ?? 20;
		const gridGroup = el("g", { class: "circuit-grid" });
		for (let x = 0; x <= CANVAS_W; x += grid) {
			gridGroup.appendChild(el("line", { x1: x, y1: 0, x2: x, y2: CANVAS_H, class: "circuit-grid-line" }));
		}
		for (let y = 0; y <= CANVAS_H; y += grid) {
			gridGroup.appendChild(el("line", { x1: 0, y1: y, x2: CANVAS_W, y2: y, class: "circuit-grid-line" }));
		}
		this.svg.appendChild(gridGroup);

		// wires
		for (const wire of this.data.wires) {
			const p1 = this.getWorldTerminalPos(wire.from.componentId, wire.from.terminal);
			const p2 = this.getWorldTerminalPos(wire.to.componentId, wire.to.terminal);
			const wirePoints = orthogonalWirePoints(p1, p2, wire.bendX);
			const points = pointsAttr(wirePoints);
			const isSelected = this.uiState.selected?.kind === "wire" && this.uiState.selected.id === wire.id;
			const hit = el("polyline", {
				points,
				class: "circuit-wire-hit",
			});
			hit.dataset.wireId = wire.id;
			this.svg.appendChild(hit);
			const line = el("polyline", {
				points,
				class: isSelected ? "circuit-wire is-selected" : "circuit-wire",
			});
			line.dataset.wireId = wire.id;
			if (wire.color) line.style.stroke = wire.color;
			this.svg.appendChild(line);

			// draggable corner handle: only exists when the wire actually
			// bends (points.length === 4), and only shown once selected so
			// it doesn't clutter an untouched diagram.
			if (isSelected && wirePoints.length === 4) {
				const bendX = wirePoints[1].x;
				const handleY = (p1.y + p2.y) / 2;
				const handle = el("rect", {
					x: bendX - 6,
					y: handleY - 6,
					width: 12,
					height: 12,
					class: "circuit-wire-bend-handle",
				});
				handle.dataset.bendHandle = wire.id;
				this.svg.appendChild(handle);
			}
		}

		// wire being drawn
		if (this.wireDraft) {
			const p1 = this.getWorldTerminalPos(this.wireDraft.from.componentId, this.wireDraft.from.terminal);
			const p2 = { x: this.wireDraft.x, y: this.wireDraft.y };
			this.svg.appendChild(
				el("polyline", {
					points: pointsAttr(orthogonalWirePoints(p1, p2)),
					class: "circuit-wire-draft",
				})
			);
		}

		// components
		for (const comp of this.data.components) {
			const g = el("g", {
				class: "circuit-component",
				transform: `translate(${comp.x} ${comp.y}) rotate(${comp.rotation})`,
			});
			g.dataset.componentId = comp.id;
			drawComponentSymbol(g, comp.type);

			const isSelected = this.uiState.selected?.kind === "component" && this.uiState.selected.id === comp.id;
			if (isSelected) {
				const def = getLocalTerminalPos(comp.type, "a");
				const bboxHalf = comp.type === "ground" ? 20 : comp.type === "node" ? 10 : 42;
				g.appendChild(
					el("rect", {
						x: -bboxHalf,
						y: -22,
						width: bboxHalf * 2,
						height: 44,
						class: "circuit-selection-box",
					})
				);
			}

			// terminals (hit targets)
			const terms: TerminalName[] = comp.type === "ground" || comp.type === "node" ? ["a"] : ["a", "b"];
			for (const t of terms) {
				const pos = getLocalTerminalPos(comp.type, t);
				const dot = el("circle", { cx: pos.x, cy: pos.y, r: 7, class: "circuit-terminal" });
				dot.dataset.componentId = comp.id;
				dot.dataset.terminal = t;
				g.appendChild(dot);
			}

			this.svg.appendChild(g);

			if (comp.label) {
				// Anchor the label just outside the component's own footprint
				// (past its terminal span), then rotate that anchor with the
				// component so the label follows it without ever landing on
				// top of the symbol. Text itself stays upright/readable.
				const halfSpan = getComponentDef(comp.type).halfSpan;
				const localAnchor = { x: halfSpan + 12, y: -10 };
				const rotatedAnchor = rotatePoint(localAnchor.x, localAnchor.y, comp.rotation);
				const textAnchor = rotatedAnchor.x > 2 ? "start" : rotatedAnchor.x < -2 ? "end" : "middle";

				const labelText = el("text", {
					x: comp.x + rotatedAnchor.x,
					y: comp.y + rotatedAnchor.y,
					class: "circuit-label",
					"text-anchor": textAnchor,
					"dominant-baseline": "middle",
				});
				labelText.textContent = comp.label;
				this.svg.appendChild(labelText);
			}
		}

		// annotations (arrows/lines/freehand sketches) - drawn last so they
		// sit on top and stay reachable even when overlapping a component.
		for (const ann of this.data.annotations) {
			const isSelected = this.uiState.selected?.kind === "annotation" && this.uiState.selected.id === ann.id;
			const points = pointsAttr(ann.points);
			const hit = el("polyline", { points, class: "circuit-annotation-hit" });
			hit.dataset.annotationId = ann.id;
			this.svg.appendChild(hit);
			const visible = el("polyline", {
				points,
				class: isSelected ? "circuit-annotation is-selected" : "circuit-annotation",
			});
			visible.dataset.annotationId = ann.id;
			if (ann.color) visible.style.stroke = ann.color;
			this.svg.appendChild(visible);

			if (ann.kind === "arrow" && ann.points.length >= 2) {
				const head = el("polygon", {
					points: arrowheadPoints(ann.points[ann.points.length - 2], ann.points[ann.points.length - 1]),
					class: "circuit-annotation-arrowhead",
				});
				if (ann.color) head.style.fill = ann.color;
				this.svg.appendChild(head);
			}
		}

		// annotation currently being drawn
		if (this.annotationDraft) {
			const draft = this.annotationDraft;
			this.svg.appendChild(
				el("polyline", { points: pointsAttr(draft.points), class: "circuit-annotation-draft" })
			);
			if (draft.kind === "arrow" && draft.points.length >= 2) {
				this.svg.appendChild(
					el("polygon", {
						points: arrowheadPoints(draft.points[draft.points.length - 2], draft.points[draft.points.length - 1]),
						class: "circuit-annotation-arrowhead circuit-annotation-draft-head",
					})
				);
			}
		}
	}
}
