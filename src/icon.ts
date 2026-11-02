export const CIRCUIT_ICON_ID = "circuit-diagram-resistor";

/** Lucide-style 24x24 line icon: a resistor zig-zag between two terminal wires. */
export const CIRCUIT_ICON_SVG = `
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
	<circle cx="2.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
	<circle cx="21.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
	<path d="M2.5 12 H6.5 L8.5 6 L11.5 18 L14.5 6 L17.5 18 L19.5 12 L21.5 12" />
</svg>
`.trim();
