import test from 'node:test';
import assert from 'node:assert/strict';
import { createAtsReview } from '../public/js/atsReview.js';
import { normalizeSuggestions, prepareDraft, applyReviewedChanges } from '../services/suggestionPolicy.js';
import { scoreResume } from '../services/atsScorer.js';

// Small DOM test double for actual controller event wiring. This verifies state
// and controls without claiming screenshot/layout or real-browser coverage.
class Element {
  constructor(tag = 'div') {
    this.tagName = tag; this.children = []; this.listeners = {}; this.textContent = '';
    this.dataset = {}; this.value = ''; this.checked = false; this.disabled = false; this.attributes = {};
    this.classList = { toggle() {} };
  }
  get parentNode() { return this.parent; }
  get isConnected() { return this.root || !!this.parent?.isConnected; }
  append(...children) { for (const child of children) { child.parent = this; this.children.push(child); } }
  replaceChildren(...children) { this.children.forEach(child => { child.parent = null; }); this.children = []; this.append(...children); }
  setAttribute(name, value) { this.attributes[name] = value; }
  focus() {}
  addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
  async dispatch(type) { await Promise.all((this.listeners[type] || []).map(listener => listener({ target: this }))); await settle(); }
}
const settle = () => new Promise(resolve => setImmediate(resolve));
function descendants(element, predicate) { return element.children.flatMap(child => [...(predicate(child) ? [child] : []), ...descendants(child, predicate)]); }

function harness(overrides = {}) {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: tag => new Element(tag) };
  const resume = { skills: [{ category: 'Languages', items: 'Python' }], experience: [{ title: 'Engineer', bullets: ['Built Python services, reducing latency by 20%.'] }], enabledSections: ['skills', 'experience'] };
  const jd = 'Python and Docker services.';
  let input = { resume, jobDescription: jd };
  const names = ['suggestionsContainer', 'suggestionsProvider', 'btnAnalyze', 'btnAnalyzeText', 'jdInput', 'scoreStatus'];
  const elements = Object.fromEntries(names.map(name => { const element = new Element(); element.root = true; return [name, element]; }));
  const applied = [];
  const controller = createAtsReview({ elements, getInput: () => input, getContext: () => 'guest-workspace', renderAnalysis(value) { controller.renderCards(value.suggestions); }, setResume(value) { input = { ...input, resume: value }; applied.push(value); controller.changed(); }, toast() {}, openModal() {}, closeModal() {}, fetchImpl: overrides.fetchImpl || (async (path, options) => {
    const body = JSON.parse(options.body);
      if (body.action === 'apply') await overrides.beforeApply?.();
    try {
      let result;
      if (path === '/api/score') result = { analysis: scoreResume(body.resume, body.jobDescription) };
      else if (body.action === 'prepare') result = { proposal: prepareDraft(body.token, body.text, body.resume, body.jobDescription) };
      else { result = applyReviewedChanges(body.resume, body.jobDescription, body.selections, body.pendingTokens); result.scoreAfter = result.analysis.matchScore; }
      return { ok: true, json: async () => ({ success: true, ...result }) };
    } catch (error) { return { ok: false, json: async () => ({ success: false, error: error.message }) }; }
  }) });
  controller.bind();
  const proposals = normalizeSuggestions([{ type: 'skill', skill: 'Docker' }, { type: 'bullet', section: 'experience', itemIndex: 0, bulletIndex: 0, optimized: resume.experience[0].bullets[0] }], resume, jd);
  return { controller, elements, proposals, applied, getInput: () => input, mutate() { input = { ...input, resume: { ...input.resume, summary: 'Changed' } }; }, cleanup() { globalThis.document = previousDocument; } };
}

test('applying suggestions one by one preserves pending edits and updates their signed references', async () => {
  const h = harness();
  try {
    const input = h.getInput();
    input.resume.experience[0].bullets.push('Maintained Python services.');
    const proposals = normalizeSuggestions([
      { type: 'bullet', section: 'experience', itemIndex: 0, bulletIndex: 0, optimized: 'Built Python services.' },
      { type: 'bullet', section: 'experience', itemIndex: 0, bulletIndex: 1, optimized: 'Maintained Python services.' },
      { type: 'skill', skill: 'Docker' }
    ], input.resume, input.jobDescription);
    const container = h.elements.suggestionsContainer;
    const button = (card, label) => descendants(card, node => node.tagName === 'button' && node.textContent === label)[0];
    h.controller.renderCards(proposals);
    const second = container.children[1];
    await button(second, 'Edit').dispatch('click');
    const editor = descendants(second, node => node.tagName === 'textarea')[0];
    editor.value = 'Maintained Python APIs.';
    await editor.dispatch('input');
    await button(container.children[0], 'Confirm and apply').dispatch('click');
    assert.equal(container.children.length, 2);
    const keptEditor = descendants(container.children[0], node => node.tagName === 'textarea')[0];
    assert.equal(keptEditor.value, 'Maintained Python APIs.');
    assert.equal(keptEditor.hidden, false);
    await button(container.children[0], 'Save edit').dispatch('click');
    await button(container.children[0], 'Confirm and apply').dispatch('click');
    assert.equal(container.children.length, 1);
    await button(container.children[0], 'Confirm and add skill').dispatch('click');
    assert.equal(h.applied.length, 3);
    assert.deepEqual(h.applied[2].experience[0].bullets, ['Built Python services.', 'Maintained Python APIs.']);
    assert.match(h.applied[2].skills.map(category => category.items).join(','), /Docker/);
  } finally { h.cleanup(); }
});

test('inline tailoring identifies the job requirement and source before applying an edited line', async () => {
  const h = harness();
  try {
    const container = h.elements.suggestionsContainer;
    h.controller.renderCards(h.proposals);
    const card = container.children[0];
    const find = (tag, value) => descendants(card, node => node.tagName === tag && (!value || node.textContent === value))[0];
    assert.ok(find('h3', 'Engineer'));
    assert.ok(find('p', 'Python and Docker services.'));
    assert.ok(find('p', 'Current wording'));
    await find('button', 'Edit').dispatch('click');
    const editor = find('textarea');
    editor.value = 'Built Python services, reducing latency by 17%.';
    await editor.dispatch('input');
    assert.equal(find('button', 'Confirm and apply').disabled, true);
    await find('button', 'Save edit').dispatch('click');
    assert.ok(find('p', editor.value));
    await find('button', 'Confirm and apply').dispatch('click');
    assert.equal(h.applied[0].experience[0].bullets[0], editor.value);
  } finally { h.cleanup(); }
});

test('a pending inline change cannot overwrite a newer resume', async () => {
  let release;
  const h = harness({ beforeApply: () => new Promise(done => { release = done; }) });
  try {
    h.controller.renderCards(h.proposals);
    const add = descendants(h.elements.suggestionsContainer, node => node.textContent === 'Confirm and apply')[0];
    const pending = add.dispatch('click');
    await settle();
    h.mutate();
    release();
    await pending;
    assert.equal(h.applied.length, 0);
  } finally { h.cleanup(); }
});

test('evaluation indicates loading and ignores a result after the resume changes', async () => {
  let resolve;
  const h = harness({ fetchImpl: () => new Promise(done => { resolve = done; }) });
  try {
    const pending = h.controller.analyze();
    assert.equal(h.elements.btnAnalyze.disabled, true);
    assert.equal(h.elements.btnAnalyze.attributes['aria-busy'], 'true');
    h.mutate();
    resolve({ ok: true, json: async () => ({ success: true, analysis: {} }) });
    await pending;
    assert.equal(h.elements.btnAnalyze.disabled, false);
    assert.equal(h.elements.btnAnalyzeText.textContent, 'Evaluate Match & Tailor Resume');
  } finally { h.cleanup(); }
});
