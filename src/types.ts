export type ComponentType =
	| "battery"
	| "dcSource"
	| "resistor"
	| "capacitor"
	| "inductor"
	| "led"
	| "diode"
	| "switch"
	| "ground"
	| "bulb"
	| "ammeter"
	| "voltmeter"
	| "node";

export interface CircuitComponent {
	id: string;
	type: ComponentType;
	x: number;
	y: number;
	/** rotation in degrees, multiple of 90 */
	rotation: number;
	label?: string;
}

export type TerminalName = "a" | "b";

export interface TerminalRef {
	componentId: string;
	terminal: TerminalName;
}

export interface Wire {
	id: string;
	from: TerminalRef;
	to: TerminalRef;
	/** CSS color string; unset falls back to the theme's default wire color */
	color?: string;
	/**
	 * X position of the wire's vertical bend segment, for right-angle routing
	 * between terminals that aren't aligned. Unset defaults to the midpoint
	 * between the two terminals; dragging the bend handle sets it explicitly.
	 */
	bendX?: number;
}

export type AnnotationKind = "line" | "arrow" | "freehand";

/** Free-form markup drawn on the canvas (arrows, lines, sketches) - not part of the electrical circuit itself. */
export interface Annotation {
	id: string;
	kind: AnnotationKind;
	points: { x: number; y: number }[];
	/** CSS color string; unset falls back to the theme's default annotation color */
	color?: string;
}

export interface CircuitData {
	components: CircuitComponent[];
	wires: Wire[];
	annotations: Annotation[];
	/** grid size used when placing/snapping components */
	grid?: number;
}

export function emptyCircuit(): CircuitData {
	return { components: [], wires: [], annotations: [], grid: 20 };
}
