import { UrlValidationError } from './lib/analyzer.js';
import { SAMPLES } from './lib/samples.js';
import { scanUrl } from './services/threatService.js';

const STORAGE_KEY = 'phishguard.demo.ledger.v1';
const MAX_LEDGER = 12;
const VERDICT_LABELS = { safe: 'Safe', suspicious: 'Suspicious', phishing: 'Phishing' };
const VERDICT_ICONS = { safe: '#i-safe', suspicious: '#i-alert', phishing: '#i-phish' };
const VERDICTS = ['safe', 'suspicious', 'phishing'];
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const $ = (selector) => document.querySelector(selector);

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function stripScheme(url) {
  return String(url ?? '').replace(/^https?:\/\//i, '');
}

function formatTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--';
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
    : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function isValidEntry(entry) {
  const result = entry?.result;
  return (
    typeof entry?.id === 'string' &&
    entry.id.length > 0 &&
    result?.simulated === true &&
    VERDICTS.includes(result.verdict) &&
    Number.isFinite(result.score) &&
    result.score >= 0 &&
    result.score <= 100 &&
    Number.isFinite(result.confidence) &&
    result.confidence >= 0 &&
    result.confidence <= 1 &&
    typeof result.summary === 'string' &&
    typeof result.normalizedUrl === 'string' &&
    Array.isArray(result.signals) &&
    result.signals.every(
      (signal) =>
        signal &&
        typeof signal.label === 'string' &&
        typeof signal.detail === 'string' &&
        Number.isFinite(signal.weight),
    )
  );
}

function loadLedger() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isValidEntry).slice(0, MAX_LEDGER) : [];
  } catch {
    return [];
  }
}

function saveLedger(ledger) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ledger));
  } catch {
    // Private mode or blocked storage: the ledger still works for this session.
  }
}

function signalMarkup(signal) {
  const weight = Number(signal.weight) || 0;
  const direction = weight >= 0 ? 'risk' : 'trust';
  const magnitude = Math.abs(weight);
  const sign = weight >= 0 ? '+' : '−';
  const width = Math.min(100, Math.max(10, Math.round((magnitude / 26) * 100)));
  return `
    <li class="signal-item signal-item--${direction}">
      <div class="signal-copy">
        <strong>${escapeHtml(signal.label)}</strong>
        <span>${escapeHtml(signal.detail)}</span>
      </div>
      <div class="signal-weight" role="img" aria-label="${weight >= 0 ? 'Raises' : 'Lowers'} risk by ${magnitude} points">
        <span class="weight-badge">${sign}${magnitude}</span>
        <span class="weight-bar" aria-hidden="true"><i style="--w: ${width}%"></i></span>
      </div>
    </li>`;
}

function resultMarkup(result) {
  const label = VERDICT_LABELS[result.verdict] ?? result.verdict;
  const icon = VERDICT_ICONS[result.verdict] ?? '#i-info';
  const confidence = Math.round(result.confidence * 100);
  return `
    <header class="result-head">
      <div class="result-head__main">
        <p class="result-kicker"><i aria-hidden="true"></i> Simulated verdict · illustrative only</p>
        <h3 class="verdict-pill" id="result-verdict">
          <svg class="icon" aria-hidden="true"><use href="${icon}"></use></svg>
          ${escapeHtml(label)}
        </h3>
        <p class="result-url"><span>URL</span>${escapeHtml(result.normalizedUrl)}</p>
      </div>
      <span class="sim-stamp" aria-hidden="true"><b>Simulated</b>not a real check</span>
    </header>
    <div class="result-body">
      <div class="risk-panel">
        <div class="gauge" role="img" aria-label="Illustrative risk score ${result.score} out of 100">
          <svg viewBox="0 0 220 220" aria-hidden="true">
            <path class="gauge-track" d="M 52.02 167.98 A 82 82 0 1 1 167.98 167.98" pathLength="100"></path>
            <path class="gauge-arc" id="gauge-arc" d="M 52.02 167.98 A 82 82 0 1 1 167.98 167.98" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"></path>
          </svg>
          <div class="gauge-center" aria-hidden="true">
            <span class="gauge-number" id="gauge-number">0</span>
            <span class="gauge-scale">/ 100</span>
            <span class="gauge-label">Illustrative risk</span>
          </div>
        </div>
        <div class="confidence">
          <div class="confidence-top"><span>Confidence · simulated</span><strong>${confidence}%</strong></div>
          <div class="confidence-bar" aria-hidden="true"><span style="--confidence: ${confidence}%"></span></div>
        </div>
      </div>
      <div class="result-insight">
        <p class="insight-label">What this means</p>
        <p class="result-summary">${escapeHtml(result.summary)}</p>
        <div class="signal-head">
          <h4>Signals that moved the score</h4>
          <div class="signal-legend" aria-hidden="true">
            <span><i class="key--risk"></i> raises risk</span>
            <span><i class="key--trust"></i> lowers risk</span>
          </div>
        </div>
        <ul class="signal-list">
          ${result.signals.map(signalMarkup).join('')}
        </ul>
      </div>
    </div>
    <footer class="result-foot">
      <span>Engine ${escapeHtml(result.engine ?? 'mock-heuristic-v0.1')} · deterministic</span>
      <span class="result-foot__sim"><i aria-hidden="true"></i> Simulated — not a real check</span>
    </footer>`;
}

export function initDemo({ scrollToElement } = {}) {
  const form = $('#scan-form');
  const input = $('#url-input');
  const scanBtn = $('#scan-btn');
  const scanIdle = scanBtn.querySelector('.scan-btn__idle');
  const scanBusy = scanBtn.querySelector('.scan-btn__busy');
  const errorEl = $('#url-error');
  const hintEl = $('#url-hint');
  const sampleRow = $('#sample-row');
  const resultStage = $('#result-stage');
  const resultEmpty = $('#result-empty');
  const resultCard = $('#result-card');
  const scanVeil = $('#scan-veil');
  const announcer = $('#verdict-announcer');
  const ledgerList = $('#ledger-list');
  const ledgerEmpty = $('#ledger-empty');
  const clearBtn = $('#clear-ledger');
  const statEls = {
    total: $('#stat-total'),
    safe: $('#stat-safe'),
    suspicious: $('#stat-suspicious'),
    phishing: $('#stat-phishing'),
  };
  const segEls = {
    safe: $('#seg-safe'),
    suspicious: $('#seg-suspicious'),
    phishing: $('#seg-phishing'),
  };
  const statsBar = $('#stats-bar');

  let ledger = loadLedger();
  let activeId = null;
  let busy = false;
  let scanToken = 0;
  let scoreFrame = 0;

  function clearError() {
    errorEl.hidden = true;
    errorEl.textContent = '';
    hintEl.hidden = false;
    input.setAttribute('aria-invalid', 'false');
  }

  function showError(message) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    hintEl.hidden = true;
    input.setAttribute('aria-invalid', 'true');
  }

  function announce(message) {
    announcer.textContent = '';
    window.setTimeout(() => {
      announcer.textContent = message;
    }, 40);
  }

  function updateStats() {
    const counts = { safe: 0, suspicious: 0, phishing: 0 };
    for (const entry of ledger) counts[entry.result.verdict] += 1;
    const total = ledger.length;

    statEls.total.textContent = String(total).padStart(2, '0');
    for (const verdict of VERDICTS) {
      statEls[verdict].textContent = String(counts[verdict]);
      const segment = segEls[verdict];
      segment.style.flexGrow = String(counts[verdict]);
      segment.style.opacity = counts[verdict] ? '1' : '0';
    }

    statsBar.setAttribute(
      'aria-label',
      total
        ? `Simulated verdict mix across ${total} scans: ${counts.safe} safe, ${counts.suspicious} suspicious, ${counts.phishing} phishing.`
        : 'No simulated scans yet.',
    );
  }

  function renderLedger() {
    ledgerList.innerHTML = ledger
      .map((entry) => {
        const result = entry.result;
        const isActive = entry.id === activeId;
        return `
          <li>
            <button
              class="ledger-item${isActive ? ' is-active' : ''}"
              type="button"
              data-id="${escapeHtml(entry.id)}"
              data-verdict="${result.verdict}"
              aria-pressed="${isActive}"
              title="${escapeHtml(result.normalizedUrl)}"
            >
              <span class="ledger-dot" aria-hidden="true"></span>
              <span class="ledger-copy">
                <span class="ledger-host">${escapeHtml(result.host ?? stripScheme(result.normalizedUrl))}</span>
                <span class="ledger-meta">${escapeHtml(result.verdictLabel ?? VERDICT_LABELS[result.verdict])} · ${escapeHtml(formatTime(entry.scannedAt))} · ${Math.round(result.confidence * 100)}% confidence</span>
              </span>
              <span class="ledger-score" aria-hidden="true">${result.score}</span>
            </button>
          </li>`;
      })
      .join('');

    ledgerEmpty.hidden = ledger.length > 0;
    clearBtn.disabled = ledger.length === 0;
  }

  function showEmpty() {
    activeId = null;
    window.cancelAnimationFrame(scoreFrame);
    resultCard.hidden = true;
    resultCard.innerHTML = '';
    delete resultCard.dataset.verdict;
    resultEmpty.hidden = false;
  }

  function animateScore(node, target, animate) {
    window.cancelAnimationFrame(scoreFrame);
    if (!animate || prefersReducedMotion.matches || target === 0) {
      node.textContent = String(target);
      return;
    }
    const started = performance.now();
    const duration = 850;
    const step = (now) => {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      node.textContent = String(Math.round(target * eased));
      if (progress < 1) scoreFrame = requestAnimationFrame(step);
    };
    scoreFrame = requestAnimationFrame(step);
  }

  function showResult(result, { animate = true, announceResult = true } = {}) {
    resultEmpty.hidden = true;
    resultCard.hidden = false;
    resultCard.dataset.verdict = result.verdict;
    resultCard.innerHTML = resultMarkup(result);

    const arc = resultCard.querySelector('#gauge-arc');
    const number = resultCard.querySelector('#gauge-number');
    const canAnimate = animate && !prefersReducedMotion.matches;
    const label = VERDICT_LABELS[result.verdict] ?? result.verdict;

    if (canAnimate) {
      // Two frames let the browser paint the empty arc before the CSS transition starts.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          arc.style.strokeDashoffset = String(100 - result.score);
          animateScore(number, result.score, true);
        });
      });
    } else {
      arc.style.transition = 'none';
      arc.style.strokeDashoffset = String(100 - result.score);
      animateScore(number, result.score, false);
    }

    if (announceResult) {
      announce(
        `Simulated result: ${label}. Illustrative risk score ${result.score} out of 100, ${Math.round(result.confidence * 100)} percent simulated confidence. ${result.summary} This is not a real security check.`,
      );
    }
  }

  function setBusy(nextBusy) {
    busy = nextBusy;
    scanBtn.disabled = nextBusy;
    scanBtn.setAttribute('aria-busy', String(nextBusy));
    resultStage.setAttribute('aria-busy', String(nextBusy));
    scanIdle.hidden = nextBusy;
    scanBusy.hidden = !nextBusy;
    resultStage.classList.toggle('is-scanning', nextBusy);
    scanVeil.hidden = !nextBusy;
    for (const chip of sampleRow.querySelectorAll('.sample-chip')) chip.disabled = nextBusy;
    clearBtn.disabled = nextBusy || ledger.length === 0;
  }

  async function runScan(rawInput) {
    if (busy) return;
    clearError();
    const token = ++scanToken;

    let result;
    setBusy(true);
    try {
      result = await scanUrl(rawInput);
    } catch (error) {
      if (token !== scanToken) return;
      setBusy(false);
      if (error instanceof UrlValidationError) {
        showError(error.message);
      } else {
        showError('The demo engine hit a snag. Please try again.');
      }
      input.focus();
      return;
    }

    if (token !== scanToken) return;
    const entry = {
      id: makeId(),
      scannedAt: result.checkedAt ?? new Date().toISOString(),
      result,
    };
    ledger.unshift(entry);
    ledger = ledger.slice(0, MAX_LEDGER);
    activeId = entry.id;
    saveLedger(ledger);

    setBusy(false);
    renderLedger();
    updateStats();
    showResult(result, { animate: true, announceResult: true });
  }

  function reopenEntry(entry) {
    // Re-rendering the list replaces the buttons, so remember whether focus was
    // inside it and put it back on the same entry afterwards.
    const hadFocus = ledgerList.contains(document.activeElement);
    activeId = entry.id;
    renderLedger();
    showResult(entry.result, { animate: true, announceResult: true });
    if (hadFocus) {
      ledgerList
        .querySelector(`.ledger-item[data-id="${CSS.escape(entry.id)}"]`)
        ?.focus({ preventScroll: true });
    }

    if (typeof scrollToElement === 'function') {
      const rect = resultCard.getBoundingClientRect();
      const offscreen = rect.top < 86 || rect.bottom > window.innerHeight - 56;
      if (offscreen) scrollToElement(resultCard, { offset: -92, duration: 0.8 });
    }
  }

  // Samples are rendered from one source of truth so chips and tests can never drift.
  sampleRow.innerHTML = SAMPLES.map(
    (sample) => `
      <button
        class="sample-chip"
        type="button"
        data-sample="${sample.id}"
        data-verdict="${sample.id}"
        aria-label="Try ${sample.label} sample: ${escapeHtml(sample.short)}"
        title="${escapeHtml(sample.intent)}"
      >
        <span class="chip-dot" aria-hidden="true"></span>
        <span class="chip-label">${escapeHtml(sample.label)}</span>
        <span class="chip-url">${escapeHtml(sample.short)}</span>
      </button>`,
  ).join('');

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (busy) return;
    const value = input.value.trim();
    if (!value) {
      showError('Paste a link to analyze, or pick a sample below.');
      input.focus();
      return;
    }
    runScan(value);
  });

  input.addEventListener('input', () => {
    if (input.getAttribute('aria-invalid') === 'true') clearError();
  });

  sampleRow.addEventListener('click', (event) => {
    const chip = event.target.closest('.sample-chip');
    if (!chip || busy) return;
    const sample = SAMPLES.find((item) => item.id === chip.dataset.sample);
    if (!sample) return;
    clearError();
    input.value = sample.url;
    runScan(sample.url);
  });

  ledgerList.addEventListener('click', (event) => {
    const button = event.target.closest('.ledger-item');
    if (!button) return;
    const entry = ledger.find((item) => item.id === button.dataset.id);
    if (entry) reopenEntry(entry);
  });

  clearBtn.addEventListener('click', () => {
    scanToken += 1;
    if (busy) setBusy(false);
    ledger = [];
    saveLedger(ledger);
    clearError();
    renderLedger();
    updateStats();
    showEmpty();
    input.focus({ preventScroll: true });
    announce('Demo ledger cleared.');
  });

  // First visit: run the safe sample once so the dashboard opens with a live example.
  // Returning visitors see their latest saved verdict instead of adding duplicate scans.
  const boot = () => {
    renderLedger();
    updateStats();
    if (ledger.length) {
      activeId = ledger[0].id;
      renderLedger();
      showResult(ledger[0].result, { animate: false, announceResult: false });
      return;
    }
    window.setTimeout(() => {
      if (busy || ledger.length || input.value.trim()) return;
      input.value = SAMPLES[0].url;
      runScan(SAMPLES[0].url);
    }, 420);
  };

  boot();
}
