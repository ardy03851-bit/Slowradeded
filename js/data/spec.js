/** AI spec text is loaded from assets/ so the downloadable file and the in-app copy never drift. */
export const AI_SPEC = { text: 'Loading specification…' };

export async function loadSpec() {
  try {
    const res = await fetch(new URL('../../assets/ai-3d-modeling-spec.txt?v=3', import.meta.url), { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.statusText);
    AI_SPEC.text = await res.text();
  } catch (err) {
    AI_SPEC.text = `Could not load the specification (${err.message}). Reload the page and try again.`;
  }
  return AI_SPEC.text;
}
