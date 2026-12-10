export function createAtsReview({ elements: e, getInput, getContext, renderAnalysis, setResume, toast, fetchImpl = fetch }) {
  let analysis = null;
  let scoreGeneration = 0;
  let analysisGeneration = 0;
  let scoreTimer;
  let scoredFingerprint = null;
  let applying = false;
  let updatingResume = false;
  const activeProposals = new Map();
  const drafts = new Map();
  const cardControls = new Set();
  const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
  const fingerprint = () => JSON.stringify(stable({ input: getInput(), context: getContext() }));
  const isCurrent = captured => captured === fingerprint();
  const text = (element, value) => { if (element) element.textContent = value; };

  async function request(path, body) {
    const response = await fetchImpl(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(90000) });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || 'Request failed. Please try again.');
    return result;
  }

  function scoreStatus(message) { text(e.scoreStatus, message); }
  function providerStatus(message = '') {
    text(e.suggestionsProvider, message || 'Recommendation method appears after evaluation.');
    if (e.suggestionsProvider) e.suggestionsProvider.hidden = false;
  }
  function analyzing(active) {
    if (e.btnAnalyze) {
      e.btnAnalyze.disabled = active;
      e.btnAnalyze.setAttribute('aria-busy', String(active));
    }
    text(e.btnAnalyzeText, active ? 'Tailoring suggestions…' : 'Evaluate Match & Tailor Resume');
  }
  function acceptAnalysis(result, captured) {
    if (!isCurrent(captured)) return false;
    analysis = result;
    scoredFingerprint = captured;
    const providers = result.recommendationProviders?.join(' + ') || result.recommendationProvider;
    providerStatus(providers ? 'Suggestions by ' + providers : '');
    renderAnalysis(result);
    return true;
  }

  async function refreshScore() {
    const captured = fingerprint();
    const generation = ++scoreGeneration;
    if (!getInput().jobDescription.trim()) {
      analysis = null;
      scoredFingerprint = null;
      providerStatus();
      text(e.scoreText, '—');
      for (const metric of [e.scoreMetricSemantic, e.scoreMetricKeywords, e.scoreMetricImpact, e.scoreMetricDomain]) text(metric, '—');
      text(e.scoreSummary, 'Evaluate your resume to see how it matches this job.');
      if (e.scoreCircle) e.scoreCircle.style.background = 'var(--score-ring-track, #2e3545)';
      text(e.suggestionsContainer, 'Paste a job description to evaluate this resume.');
      text(e.missingSkillsTags, ''); text(e.foundSkillsTags, '');
      scoreStatus('Job description needed');
      return;
    }
    scoreStatus('Updating score…');
    try {
      const { analysis: result } = await request('/api/score', getInput());
      if (generation !== scoreGeneration || !isCurrent(captured)) return;
      const same = scoredFingerprint === captured;
      acceptAnalysis({
        ...result,
        suggestions: same ? analysis?.suggestions : undefined,
        providerUsed: same ? analysis?.providerUsed : 'Deterministic scorer',
        recommendationProvider: same ? analysis?.recommendationProvider : undefined,
        recommendationProviders: same ? analysis?.recommendationProviders : undefined
      }, captured);
    } catch (error) {
      if (generation === scoreGeneration && isCurrent(captured)) scoreStatus(analysis ? 'Previous score — outdated (server unavailable)' : 'Score unavailable (server offline)');
    }
  }

  function changed() {
    if (updatingResume) return;
    scoreGeneration += 1;
    analysisGeneration += 1;
    analyzing(false);
    if (scoredFingerprint !== fingerprint()) {
      drafts.clear();
      activeProposals.clear();
      providerStatus();
      scoreStatus('Updating score…');
      text(e.suggestionsContainer, 'Resume changed. Evaluate Match to refresh recommendations.');
      text(e.missingSkillsTags, ''); text(e.foundSkillsTags, '');
    }
    clearTimeout(scoreTimer);
    scoreTimer = setTimeout(refreshScore, 450);
  }

  async function analyze() {
    if (!getInput().jobDescription.trim()) { toast('Paste a target job description first.', 'warning'); return; }
    const captured = fingerprint();
    const generation = ++analysisGeneration;
    const input = getInput();
    clearTimeout(scoreTimer);
    scoreGeneration += 1;
    analyzing(true);
    providerStatus('Finding a suggestion provider…');
    scoreStatus('Evaluating match…');
    try {
      const result = await request('/api/analyze-match', input);
      if (generation !== analysisGeneration) return;
      drafts.clear();
      acceptAnalysis(result.analysis, captured);
    } catch (error) {
      if (generation === analysisGeneration && isCurrent(captured)) {
        providerStatus();
        toast('Could not load tailoring suggestions. ' + error.message, 'warning');
        await refreshScore();
      }
    } finally {
      if (generation === analysisGeneration) analyzing(false);
    }
  }

  async function reviewSkill(skill) {
    const captured = fingerprint();
    const existing = Array.from(e.suggestionsContainer.children).find(card => card.dataset.skill === skill.toLowerCase());
    if (existing) { existing.focus(); return; }
    try {
      const result = await request('/api/skill-suggestion', { ...getInput(), skill });
      if (isCurrent(captured) && result.proposals.length) {
        const wrapper = create('div');
        renderCards(result.proposals, wrapper);
        const card = wrapper.firstElementChild;
        if (!e.suggestionsContainer.querySelector('article')) e.suggestionsContainer.replaceChildren();
        e.suggestionsContainer.prepend(card);
        card.focus();
      }
    } catch (error) { if (isCurrent(captured)) toast(error.message, 'error'); }
  }

  function create(tag, value, className) {
    const element = document.createElement(tag);
    if (value != null) element.textContent = value;
    if (className) element.className = className;
    return element;
  }

  function renderCards(proposals, container = e.suggestionsContainer) {
    if (!container) return;
    if (container === e.suggestionsContainer) {
      activeProposals.clear();
      cardControls.clear();
    }
    container.replaceChildren();
    const captured = fingerprint();
    const labels = { skills: 'Skills', education: 'Education', projects: 'Project', experience: 'Work experience', summary: 'Professional summary' };
    const items = [...(proposals || [])].sort((a, b) => Number(b.type === 'bullet') - Number(a.type === 'bullet'));
    for (const initial of items) {
      let proposal = initial;
      activeProposals.set(proposal.id, proposal);
      const draft = drafts.get(proposal.id);
      let revision = 0;
      let busy = false;
      let ready = draft ? draft.ready : !proposal.needsInput;
      const card = create('article', null, 'ats-suggestion-card ats-inline-card');
      card.tabIndex = -1;
      card.append(create('span', labels[proposal.section] || proposal.section || 'Resume', 'ats-category'));
      if (proposal.type === 'bullet') {
        const item = getInput().resume[proposal.section][proposal.itemIndex];
        const target = proposal.section === 'projects' ? item.name : [item.title || item.role, item.company].filter(Boolean).join(' · ');
        card.append(create('h3', target || labels[proposal.section] + ' ' + (proposal.itemIndex + 1), 'ats-card-title'));
      }
      function field(label, value, className) {
        const group = create('div');
        const content = create('p', value, className);
        group.append(create('p', label, 'ats-field-label'), content);
        card.append(group);
        return content;
      }
      if (proposal.type === 'bullet' || proposal.type === 'skill') field('From the job description', proposal.requirement, 'ats-job-quote');
      if (proposal.type === 'skill') {
        card.dataset.skill = proposal.skill.toLowerCase();
        card.append(create('p', proposal.evidence.length ? 'Mentioned in your resume.' : 'Add this skill only if you have used it.', 'ats-evidence-line'));
      } else {
        field('Current wording', proposal.original, 'ats-evidence-line');
      }
      if (proposal.type === 'bullet') card.append(create('p', proposal.reason, 'ats-recommended-line'));
      const line = field(proposal.type === 'skill' ? 'Suggested skill' : 'Suggested wording', proposal.optimized, 'ats-recommended-line');
      line.parentNode.hidden = !proposal.optimized;
      const editor = create('textarea'); editor.value = draft?.text ?? (proposal.optimized || proposal.original || ''); editor.rows = 3; editor.maxLength = 4000;
      editor.className = 'suggestion-textarea'; editor.hidden = draft ? draft.hidden : !proposal.needsInput;
      editor.setAttribute('aria-label', 'Edit recommended ' + (labels[proposal.section] || 'resume text'));
      const saveEdit = create('button', 'Save edit', 'btn btn-secondary'); saveEdit.type = 'button'; saveEdit.hidden = editor.hidden;
      const status = create('p', proposal.needsInput ? 'Edit your wording above, then save it.' : '', 'ats-inline-status'); status.setAttribute('aria-live', 'polite');
      const actions = create('div', null, 'ats-inline-actions');
      const edit = create('button', 'Edit', 'btn btn-secondary'); edit.type = 'button';
      const add = create('button', proposal.type === 'skill' ? 'Confirm and add skill' : 'Confirm and apply', 'btn btn-primary'); add.type = 'button';
      const update = () => {
        add.disabled = applying || busy || !ready || !isCurrent(captured);
        add.hidden = !editor.hidden;
        edit.hidden = !editor.hidden || proposal.type === 'skill';
        edit.disabled = busy;
        saveEdit.hidden = editor.hidden;
        saveEdit.disabled = applying || busy || !editor.value.trim();
      };
      cardControls.add(update);
      const rememberDraft = () => drafts.set(proposal.id, { text: editor.value, hidden: editor.hidden, ready });
      edit.addEventListener('click', () => { editor.hidden = false; rememberDraft(); update(); editor.focus(); });
      editor.addEventListener('input', () => { revision += 1; ready = false; rememberDraft(); update(); });
      saveEdit.addEventListener('click', async () => {
        const version = revision; busy = true; update();
        try {
          const result = await request('/api/review-changes', { ...getInput(), action: 'prepare', token: proposal.token, text: editor.value });
          if (!isCurrent(captured) || version !== revision) return;
          proposal = result.proposal; ready = true; line.textContent = proposal.optimized;
          activeProposals.set(proposal.id, proposal);
          if (analysis?.suggestions) analysis.suggestions = analysis.suggestions.map(item => item.id === proposal.id ? proposal : item);
          line.parentNode.hidden = false; editor.value = proposal.optimized;
          editor.hidden = true; status.textContent = 'Edit saved. Confirm to apply it to your resume.';
          rememberDraft();
        } catch (error) { if (isCurrent(captured)) status.textContent = error.message; }
        finally { busy = false; update(); }
      });
      add.addEventListener('click', async () => {
        if (add.disabled) return;
        if (applying) return;
        applying = true;
        for (const refresh of cardControls) refresh();
        const version = revision; busy = true; update(); status.textContent = 'Adding to resume…';
        try {
          const result = await request('/api/review-changes', {
            ...getInput(), action: 'apply',
            pendingTokens: [...activeProposals.values()].map(item => item.token),
            selections: [{ token: proposal.token, confirmedText: proposal.optimized, confirmedClaims: proposal.claims.map(claim => claim.id) }]
          });
          if (!isCurrent(captured) || version !== revision) return;
          scoreGeneration += 1; analysisGeneration += 1;
          updatingResume = true;
          try { setResume(result.resume); } finally { updatingResume = false; }
          clearTimeout(scoreTimer);
          drafts.delete(proposal.id);
          acceptAnalysis({
            ...result.analysis,
            suggestions: result.remainingSuggestions || [],
            providerUsed: analysis?.providerUsed,
            recommendationProvider: analysis?.recommendationProvider,
            recommendationProviders: analysis?.recommendationProviders
          }, fingerprint());
          toast('Resume updated and match score recalculated.', 'success');
        } catch (error) { if (isCurrent(captured)) status.textContent = error.message; }
        finally {
          busy = false; applying = false;
          update();
          for (const refresh of cardControls) refresh();
        }
      });
      actions.append(saveEdit, edit, add); card.append(editor, status, actions); update(); container.append(card);
    }
    if (!items.length) container.append(create('p', proposals ? 'No further suggestions for this job description.' : 'Evaluate the match to see suggestions for this job.', 'ats-inline-status'));
  }

  function bind() {
    e.jdInput?.addEventListener('input', changed);
  }

  return { analyze, changed, refreshScore, reviewSkill, renderCards, bind };
}
