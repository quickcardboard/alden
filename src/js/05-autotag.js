    function normalizeHashtag(raw) {
      const cleaned = String(raw || '').trim().replace(/\s+/g, '').replace(/[^a-zA-Z0-9_#-]/g, '').toLowerCase();
      if (!cleaned || cleaned === '#') return '';
      return cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
    }

    function getGCalFilterTagSet() {
      const g = (typeof db !== 'undefined' && db.settings && db.settings.gcal) || {};
      const raw = (g.hashtagFilter || '').trim();
      if (!raw) return new Set();
      return new Set(raw.split(/[\s,]+/).map(normalizeHashtag).filter(Boolean));
    }

    function matchAutoTagRules(text, resolvedType = 'todo') {
      const rules = (typeof db !== 'undefined' && db.settings && Array.isArray(db.settings.autoTagRules))
        ? db.settings.autoTagRules : [];
      const src = String(text || '');
      if (!src.trim() || !rules.length) return [];
      const out = [];
      const seen = new Set();
      const lower = src.toLowerCase();
      for (const r of rules) {
        if (!r || r.enabled === false) continue;
        if (r.scope && r.scope !== 'all' && r.scope !== resolvedType) continue;
        const tag = normalizeHashtag(r.tag);
        if (!tag || seen.has(tag)) continue;
        const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`(?:^|\\s)${escapedTag}(?:\\b|$)`, 'i').test(lower)) continue;
        const kws = String(r.keywords || '').split(',').map(k => k.trim()).filter(Boolean);
        const hit = kws.some(kw => {
          const esc = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return new RegExp(`(?:^|[^a-z0-9_])${esc}(?:$|[^a-z0-9_])`, 'i').test(lower);
        });
        if (hit) {
          seen.add(tag);
          out.push(tag);
        }
      }
      return out;
    }

    function syncAutoTagCountUI() {
      const badge = document.getElementById('settings-autotag-count');
      if (!badge) return;
      const rules = Array.isArray(db.settings.autoTagRules) ? db.settings.autoTagRules : [];
      const activeCount = rules.filter(r => r && r.enabled !== false).length;
      badge.textContent = `${activeCount} active`;
    }

    function openAutoTagRulesModal() {
      const modal = document.getElementById('autotag-rules-modal');
      if (!modal) return;
      renderAutoTagRules();
      modal.classList.add('is-open');
      syncSheetViewport();
    }

    function closeAutoTagRulesModal() {
      const modal = document.getElementById('autotag-rules-modal');
      if (modal) modal.classList.remove('is-open');
      syncSheetViewport();
      syncAutoTagCountUI();
      ['overlay', 'inline', 'rowedit'].forEach(sc => {
        if (document.getElementById(`${sc}-input`)) updateComposerLive(sc);
      });
    }

    function renderAutoTagRules() {
      const list = document.getElementById('autotag-rules-list');
      if (!list) return;
      const rules = Array.isArray(db.settings.autoTagRules) ? db.settings.autoTagRules : [];
      const calSet = getGCalFilterTagSet();
      syncAutoTagCountUI();
      if (!rules.length) {
        list.innerHTML = `<div class="py-6 text-center text-[var(--muted-foreground)] border border-dashed border-[var(--card-border)] ql-card-radius">No auto-tag rules yet. Add keywords above to tag entries automatically.</div>`;
        return;
      }
      const scopeLabels = { todo: 'To-Do', log: 'Log', notes: 'Notes' };
      list.innerHTML = rules.map(r => {
        const tag = normalizeHashtag(r.tag);
        const onCal = calSet.has(tag);
        const on = r.enabled !== false;
        return `
          <div class="flex items-start justify-between gap-2 p-2.5 ql-card-radius border border-[var(--card-border)] bg-[var(--card)] ${on ? '' : 'opacity-60'}">
            <label class="flex items-start gap-2.5 flex-1 min-w-0 cursor-pointer select-none">
              <input type="checkbox" ${on ? 'checked' : ''} onchange="toggleAutoTagRule('${jsArg(r.id)}')" class="mt-0.5 shrink-0" style="accent-color: var(--ql-accent);" />
              <div class="min-w-0 space-y-0.5">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="hashtag-chip font-mono text-[11px] font-medium">${escapeHTML(tag)}</span>
                  ${r.scope && r.scope !== 'all' ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] border border-[var(--card-border)] text-[var(--muted-foreground)]">${scopeLabels[r.scope] || r.scope}</span>` : ''}
                  ${onCal ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-medium" style="background: var(--ql-accent-soft); color: var(--ql-accent);">Cal</span>` : ''}
                </div>
                <div class="text-[11px] text-[var(--muted-foreground)] break-words">${escapeHTML(r.keywords || '')}</div>
              </div>
            </label>
            <button type="button" onclick="deleteAutoTagRule('${jsArg(r.id)}')" title="Delete rule" aria-label="Delete rule" class="tap-feel shrink-0 p-1 text-[var(--muted-foreground)] hover:text-[var(--error)]">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
        `;
      }).join('');
    }

    function addAutoTagRule() {
      const kwEl = document.getElementById('autotag-kw-input');
      const tagEl = document.getElementById('autotag-tag-input');
      const scEl = document.getElementById('autotag-scope-select');
      const keywords = kwEl ? kwEl.value.split(',').map(k => k.trim()).filter(Boolean).join(', ') : '';
      const tag = normalizeHashtag(tagEl ? tagEl.value : '');
      const scope = (scEl && ['all', 'todo', 'log', 'notes'].includes(scEl.value)) ? scEl.value : 'all';
      if (!keywords || !tag) { showToast('Enter keywords and a #tag'); return; }
      if (!Array.isArray(db.settings.autoTagRules)) db.settings.autoTagRules = [];
      db.settings.autoTagRules.unshift({
        id: 'atr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        keywords,
        tag,
        scope,
        enabled: true
      });
      if (kwEl) kwEl.value = '';
      if (tagEl) tagEl.value = '';
      if (scEl) scEl.value = 'all';
      saveDB();
      renderAutoTagRules();
      ['overlay', 'inline', 'rowedit'].forEach(sc => {
        if (document.getElementById(`${sc}-input`)) updateComposerLive(sc);
      });
      triggerHaptic('light');
      showToast(`Added rule → ${tag}`);
    }

    function toggleAutoTagRule(id) {
      const r = (db.settings.autoTagRules || []).find(x => x.id === id);
      if (!r) return;
      r.enabled = r.enabled === false;
      saveDB();
      renderAutoTagRules();
      ['overlay', 'inline', 'rowedit'].forEach(sc => {
        if (document.getElementById(`${sc}-input`)) updateComposerLive(sc);
      });
    }

    function deleteAutoTagRule(id) {
      if (!Array.isArray(db.settings.autoTagRules)) return;
      db.settings.autoTagRules = db.settings.autoTagRules.filter(x => x.id !== id);
      saveDB();
      renderAutoTagRules();
      ['overlay', 'inline', 'rowedit'].forEach(sc => {
        if (document.getElementById(`${sc}-input`)) updateComposerLive(sc);
      });
    }

    function dismissComposerAutoTag(scope, tag) {
      const c = state.composers[scope];
      if (!c) return;
      if (!Array.isArray(c.dismissedAutoTags)) c.dismissedAutoTags = [];
      if (!c.dismissedAutoTags.includes(tag)) c.dismissedAutoTags.push(tag);
      updateComposerLive(scope);
    }

    function isGCalSynced(entry) {
      const g = db.settings.gcal;
      if (!g || !g.connected || !entry.isFuture || entry.type === 'notes') return false;
      if (!g.syncFutureTodos) return false;
      const rawFilter = (g.hashtagFilter || '').trim();
      if (!rawFilter) return true;
      const tags = rawFilter.split(/[\s,]+/).map(t => t.toLowerCase()).filter(Boolean).map(t => t.startsWith('#') ? t : `#${t}`);
      if (!tags.length) return true;
      const lowerText = (entry.text || '').toLowerCase();
      return tags.some(tag => {
        const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?:^|\\s)${escaped}(?:\\b|$)`).test(lowerText);
      });
    }

