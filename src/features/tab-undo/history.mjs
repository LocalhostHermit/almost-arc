// The undo history: steps of actions, this session only. Actions recorded
// within BATCH_MS of each other are one step (Zen's Clear closes many tabs at
// once; one Cmd+Z reopens them all).

const MAX_STEPS = 50;
const BATCH_MS = 80;

export class History {
  #steps = [];
  #batch = null;
  #timer = 0;
  #win;

  constructor(win) {
    this.#win = win;
  }

  get size() {
    return this.#steps.length;
  }

  record(action) {
    if (!this.#batch) {
      this.#batch = [];
      this.#steps.push(this.#batch);
      if (this.#steps.length > MAX_STEPS) this.#steps.shift();
    }
    this.#batch.push(action);
    this.#win.clearTimeout(this.#timer);
    this.#timer = this.#win.setTimeout(() => (this.#batch = null), BATCH_MS);
  }

  /** The newest step, removed; closes the step being recorded. */
  pop() {
    this.#endBatch();
    return this.#steps.pop() ?? null;
  }

  clear() {
    this.#endBatch();
    this.#steps.length = 0;
  }

  #endBatch() {
    this.#win.clearTimeout(this.#timer);
    this.#batch = null;
  }
}
