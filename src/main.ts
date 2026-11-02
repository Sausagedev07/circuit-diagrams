import { addIcon, MarkdownPostProcessorContext, MarkdownRenderChild, MarkdownView, Plugin, TFile } from "obsidian";
import { CircuitData, emptyCircuit } from "./types";
import { CircuitEditor } from "./CircuitEditor";
import { CIRCUIT_ICON_ID, CIRCUIT_ICON_SVG } from "./icon";

const CODE_BLOCK_LANG = "circuit";

function parseCircuitData(source: string): CircuitData {
	const trimmed = source.trim();
	if (!trimmed) return emptyCircuit();
	try {
		const parsed = JSON.parse(trimmed);
		return {
			components: Array.isArray(parsed.components) ? parsed.components : [],
			wires: Array.isArray(parsed.wires) ? parsed.wires : [],
			grid: typeof parsed.grid === "number" ? parsed.grid : 20,
		};
	} catch (e) {
		return emptyCircuit();
	}
}

function insertCircuitTemplate(editor: { replaceSelection: (text: string) => void }) {
	const template = "```circuit\n" + JSON.stringify(emptyCircuit(), null, 2) + "\n```\n";
	editor.replaceSelection(template);
}

export default class CircuitDiagramsPlugin extends Plugin {
	async onload() {
		addIcon(CIRCUIT_ICON_ID, CIRCUIT_ICON_SVG);

		this.registerMarkdownCodeBlockProcessor(CODE_BLOCK_LANG, (source, el, ctx) => {
			this.renderCircuitBlock(source, el, ctx);
		});

		this.addCommand({
			id: "insert-circuit-diagram",
			name: "Schaltplan einfügen",
			editorCallback: (editor) => insertCircuitTemplate(editor),
		});

		this.addRibbonIcon(CIRCUIT_ICON_ID, "Schaltplan einfügen", () => {
			const view = this.app.workspace.getActiveViewOfType(MarkdownView);
			if (!view) return;
			insertCircuitTemplate(view.editor);
		});
	}

	private renderCircuitBlock(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext) {
		const data = parseCircuitData(source);

		const saveToFile = async (next: CircuitData) => {
			const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
			if (!(file instanceof TFile)) return;
			const section = ctx.getSectionInfo(el);
			if (!section) return;

			await this.app.vault.process(file, (content) => {
				const lines = content.split("\n");
				const newBlock = JSON.stringify(next, null, 2);
				const before = lines.slice(0, section.lineStart + 1);
				const after = lines.slice(section.lineEnd);
				return [...before, ...newBlock.split("\n"), ...after].join("\n");
			});
		};

		let saveTimeout: number | undefined;
		const scheduleSave = (next: CircuitData) => {
			if (saveTimeout) window.clearTimeout(saveTimeout);
			saveTimeout = window.setTimeout(() => saveToFile(next), 150);
		};

		const editor = new CircuitEditor(el, data, scheduleSave);

		class CircuitRenderChild extends MarkdownRenderChild {
			onunload() {
				editor.destroy();
			}
		}
		ctx.addChild(new CircuitRenderChild(el));
	}
}
