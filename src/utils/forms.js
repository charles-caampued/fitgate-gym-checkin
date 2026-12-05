/** True for errors a form should show to the user instead of an error page. */
function isFormError(err) {
  return err && [400, 401, 403, 409].includes(err.status) && err.code !== 'csrf_failed';
}

/** Copy of submitted values without secrets, for re-filling a form. */
function safeValues(body = {}) {
  const out = {};
  for (const [k, v] of Object.entries(body)) {
    if (k === '_csrf' || /password/i.test(k)) continue;
    out[k] = typeof v === 'string' ? v : '';
  }
  return out;
}

export { isFormError, safeValues };
