/**
 * Members page: live search (progressive; the form still works without this file).
 *
 * - Results update while you type (250 ms after the last key), without reloading the page.
 *   The server does the searching: this file asks for the same /members?q=… page and swaps in
 *   its results, so the rules live in one place (src/repositories/membersRepository.js).
 * - The URL follows the search, so Back, refresh and sharing the link keep it.
 * - Matching text is highlighted in the name, member ID and contact columns.
 * - Keys: "/" jumps to the search box, Esc clears it, Enter opens the member when only one matches.
 */
const DELAY_MS = 250;

// Same idea as fold() on the server: lowercase, accents removed, one character per character.
const fold = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const isPhoneLike = (text) => /^\+?[\d\s().-]+$/.test(text) && /\d/.test(text);

export function initMemberSearch() {
  const form = document.querySelector('form[data-member-search]');
  if (!form) return;
  const input = form.querySelector('input[name="q"]');
  const hint = form.querySelector('[data-search-hint]');
  const defaultHint = hint ? hint.textContent : '';
  let timer = 0;
  let controller = null;

  // Live search is running, so the Search button is not needed: hide it (Enter still works).
  // Without JavaScript this line never runs and the button stays, so the form still works.
  const button = form.querySelector('button[type="submit"]');
  if (button) button.hidden = true;
  form.classList.add('is-live');

  const currentUrl = () => {
    const params = new URLSearchParams(new FormData(form));
    for (const [k, v] of [...params]) if (!v.trim()) params.delete(k);
    const s = params.toString();
    return `/members${s ? `?${s}` : ''}`;
  };

  async function run() {
    const url = currentUrl();
    if (controller) controller.abort(); // only the newest search may update the page
    controller = new AbortController();
    const results = document.querySelector('[data-search-results]');
    results?.setAttribute('aria-busy', 'true');
    try {
      const res = await fetch(url, { headers: { Accept: 'text/html' }, signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const freshResults = doc.querySelector('[data-search-results]');
      const freshCount = doc.querySelector('[data-search-count]');
      if (!freshResults || !results) throw new Error('unexpected page');
      results.replaceWith(document.adoptNode(freshResults));
      const count = document.querySelector('[data-search-count]');
      if (count && freshCount) count.textContent = freshCount.textContent;
      history.replaceState(null, '', url);
      highlight(input.value);
      updateHint();
    } catch (err) {
      if (err.name === 'AbortError') return;
      // Live search failed (offline, server asleep): fall back to a normal page load.
      form.submit();
    } finally {
      document.querySelector('[data-search-results]')?.removeAttribute('aria-busy');
    }
  }

  function rows() {
    return [...document.querySelectorAll('[data-search-results] tbody tr')];
  }

  function updateHint() {
    if (!hint) return;
    hint.textContent = input.value.trim() && rows().length === 1 ? 'One match: press Enter to open it.' : defaultHint;
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(run, DELAY_MS);
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && input.value) {
      event.preventDefault();
      input.value = '';
      clearTimeout(timer);
      run();
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    // Enter right after typing: finish the search first, so we act on the current results.
    clearTimeout(timer);
    await run();
    const only = rows();
    if (input.value.trim() && only.length === 1) {
      const link = only[0].querySelector('a[href^="/members/"]');
      if (link) window.location.assign(link.href);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    const t = event.target;
    if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    event.preventDefault();
    input.focus();
    input.select();
  });

  highlight(input.value);
  updateHint();
}

/**
 * Wrap the parts of the name, member ID and contact that match the search in <mark>.
 * Works on text nodes only (no innerHTML), so it cannot inject markup.
 */
function highlight(raw) {
  const text = raw.trim();
  if (!text) return;
  let terms;
  if (isPhoneLike(text)) {
    // Phones show as 0917 123 4567: match the digits whatever spacing was typed.
    const digits = text.replace(/[^\d+]/g, '').replace(/^\+?63/, '0');
    terms = [{ digits }];
  } else {
    terms = fold(text).split(/\s+/).filter(Boolean).map((t) => ({ word: t }));
  }
  document.querySelectorAll('[data-search-results] [data-hl]').forEach((cell) => {
    const node = cell.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE || cell.childNodes.length !== 1) return;
    const original = node.textContent;
    const ranges = [];
    for (const term of terms) {
      if (term.word) {
        const folded = fold(original);
        if (folded.length !== original.length) continue; // unusual characters: skip, never mis-mark
        let from = 0;
        let at;
        while (term.word && (at = folded.indexOf(term.word, from)) !== -1) {
          ranges.push([at, at + term.word.length]);
          from = at + term.word.length;
        }
      } else if (term.digits) {
        // Map digit positions back to the formatted text ("0917 123 4567").
        const positions = [];
        for (let i = 0; i < original.length; i++) if (/\d/.test(original[i])) positions.push(i);
        const onlyDigits = positions.map((i) => original[i]).join('');
        const at = onlyDigits.indexOf(term.digits);
        if (at !== -1) ranges.push([positions[at], positions[at + term.digits.length - 1] + 1]);
      }
    }
    if (!ranges.length) return;
    ranges.sort((a, b) => a[0] - b[0]);
    const frag = document.createDocumentFragment();
    let pos = 0;
    for (const [start, end] of ranges) {
      if (start < pos) continue; // overlapping terms: keep the first
      frag.append(original.slice(pos, start));
      const mark = document.createElement('mark');
      mark.textContent = original.slice(start, end);
      frag.append(mark);
      pos = end;
    }
    frag.append(original.slice(pos));
    cell.replaceChildren(frag);
  });
}
