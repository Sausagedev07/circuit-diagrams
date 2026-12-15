import { App, Modal } from "obsidian";

/**
 * Obsidian/Electron does not implement `window.prompt` (it returns
 * immediately with no dialog shown), so label editing needs a real modal.
 */
class LabelModal extends Modal {
	private result: string | null = null;
	private settled = false;

	constructor(app: App, private initial: string, private onSettle: (value: string | null) => void) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.createEl("h3", { text: "Label für Bauteil" });

		const input = contentEl.createEl("input", { type: "text", cls: "circuit-label-modal-input" });
		input.value = this.initial;

		const submit = () => {
			this.result = input.value;
			this.close();
		};

		input.addEventListener("keydown", (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				submit();
			} else if (e.key === "Escape") {
				e.preventDefault();
				this.result = null;
				this.close();
			}
		});

		const buttonRow = contentEl.createDiv({ cls: "circuit-label-modal-buttons" });
		const okBtn = buttonRow.createEl("button", { text: "Übernehmen", cls: "mod-cta" });
		okBtn.addEventListener("click", submit);
		const cancelBtn = buttonRow.createEl("button", { text: "Abbrechen" });
		cancelBtn.addEventListener("click", () => {
			this.result = null;
			this.close();
		});

		window.setTimeout(() => {
			input.focus();
			input.select();
		}, 0);
	}

	onClose() {
		this.contentEl.empty();
		if (!this.settled) {
			this.settled = true;
			this.onSettle(this.result);
		}
	}
}

export function requestLabelViaModal(app: App, current: string): Promise<string | null> {
	return new Promise((resolve) => {
		new LabelModal(app, current, resolve).open();
	});
}
