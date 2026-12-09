/**
 * "Send to Fieldwork": a bookmarklet that collects the text of the page you're
 * on (for example a LinkedIn profile with Apollo, Lusha or Kaspr panels open)
 * and opens Fieldwork with it in the paste box.
 *
 * Hand-off: the text travels in the URL *fragment* (#collect=…), which browsers
 * never send to any server. Fieldwork moves it straight into sessionStorage and
 * wipes it from the address bar and history.
 *
 * Limits, honestly: browsers don't let any page read inside another origin's
 * frames, so an extension panel drawn in a protected frame can't be captured.
 * Open panels in the page itself (shadow DOM) and selected text are captured.
 */

export const COLLECT_PREFIX = "#collect=";
export const COLLECT_KEY = "fieldwork.collect";
export const COLLECT_MAX = 30_000;

export function bookmarkletCode(origin: string): string {
  const src = `(function(){try{var F=${JSON.stringify(origin)};var o=[];o.push('Page title: '+document.title);o.push('Source page: '+location.href.split('?')[0].split('#')[0]);var n=0;var all=document.querySelectorAll('*');for(var i=0;i<all.length&&i<30000;i++){var r=all[i].shadowRoot;if(r&&r.textContent&&r.textContent.trim().length>30&&n<8){n++;o.push('--- Extension panel ---\\n'+r.textContent.replace(/\\s{3,}/g,'\\n'));}}var f=document.querySelectorAll('iframe');for(var j=0;j<f.length;j++){try{var d=f[j].contentDocument;if(d&&d.body&&d.body.innerText.trim().length>30){o.push('--- Panel ---\\n'+d.body.innerText);}}catch(e){}}var s=String(window.getSelection()||'');if(s.trim()){o.push('--- Selected text ---\\n'+s);}o.push('--- Page ---\\n'+(document.body?document.body.innerText:''));var t=o.join('\\n\\n').replace(/\\n{3,}/g,'\\n\\n').slice(0,${COLLECT_MAX});window.open(F+'/${COLLECT_PREFIX}'+encodeURIComponent(t),'_blank');}catch(e){alert('Send to Fieldwork: '+e.message);}})();`;
  return `javascript:${encodeURI(src)}`;
}

export type Collected = { text: string; source: string | null; name: string | null; linkedinUrl: string | null };

/** Reads what the bookmarklet sent: the source page, and a name from a LinkedIn tab title. */
export function parseCollected(raw: string): Collected {
  const text = raw.slice(0, COLLECT_MAX);
  const source = text.match(/^Source page: (\S+)/m)?.[1] ?? null;
  const title = text.match(/^Page title: (.+)$/m)?.[1]?.trim() ?? "";
  // LinkedIn titles look like "(3) Priya Natarajan-Hale | LinkedIn" or "Priya Natarajan-Hale - VP Engineering - Halden | LinkedIn".
  let name: string | null = null;
  if (/\|\s*LinkedIn\s*$/i.test(title)) {
    const left = title.replace(/^\(\d+\)\s*/, "").replace(/\s*\|\s*LinkedIn\s*$/i, "");
    const candidate = left.split(/\s+[-–]\s+/)[0]!.trim();
    if (/^[\p{L}'’.\- ]{3,60}$/u.test(candidate) && candidate.split(" ").length >= 2) name = candidate;
  }
  const linkedinUrl = source && /linkedin\.com\/in\//i.test(source) ? source : null;
  let host: string | null = null;
  try {
    host = source ? new URL(source).hostname.replace(/^www\./, "") : null;
  } catch {
    host = null;
  }
  return { text, source: host, name, linkedinUrl };
}

/** Called once on page load: move a hand-off out of the URL before anything else runs. */
export function captureFromHash(): void {
  if (typeof window === "undefined" || !window.location.hash.startsWith(COLLECT_PREFIX)) return;
  try {
    const raw = decodeURIComponent(window.location.hash.slice(COLLECT_PREFIX.length));
    window.sessionStorage.setItem(COLLECT_KEY, raw.slice(0, COLLECT_MAX));
  } catch {
    /* malformed or storage blocked: ignore */
  }
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

export function takeCollected(): Collected | null {
  try {
    const raw = window.sessionStorage.getItem(COLLECT_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(COLLECT_KEY);
    return parseCollected(raw);
  } catch {
    return null;
  }
}
