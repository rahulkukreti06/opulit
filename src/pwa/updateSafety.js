const listeners = new Set()
const activeOperations = new Set()
const dirtyForms = new Set()

function emit() {
  const snapshot = { busy: activeOperations.size > 0, dirty: dirtyForms.size > 0 }
  listeners.forEach((listener) => listener(snapshot))
}

export const updateSafety = {
  begin(label = 'operation') { if (!activeOperations.has(label)) { activeOperations.add(label); emit() }; return () => this.end(label) },
  end(label = 'operation') { if (activeOperations.delete(label)) emit() },
  setDirty(id, dirty) { const changed = dirty ? !dirtyForms.has(id) : dirtyForms.has(id); if (dirty) dirtyForms.add(id); else dirtyForms.delete(id); if (changed) emit() },
  isSafe() { return activeOperations.size === 0 && dirtyForms.size === 0 },
  subscribe(listener) { listeners.add(listener); listener({ busy: activeOperations.size > 0, dirty: dirtyForms.size > 0 }); return () => listeners.delete(listener) },
}

// Available to non-React payment and checkout integrations as well.
if (typeof window !== 'undefined') window.opulitUpdateSafety = updateSafety

// A conservative baseline for legacy forms: a changed form is unsafe, and a submit
// reserves a mutation window. Feature code can use window.opulitUpdateSafety for an
// exact begin/end pair when adding new flows.
if (typeof window !== 'undefined') {
  let formNumber = 0
  const formIds = new Map()
  const formId = (form) => {
    if (!formIds.has(form)) formIds.set(form, `form-${++formNumber}`)
    return formIds.get(form)
  }
  document.addEventListener('input', (event) => {
    const form = event.target.closest?.('form')
    if (form) updateSafety.setDirty(formId(form), true)
  }, true)
  document.addEventListener('reset', (event) => updateSafety.setDirty(formId(event.target), false), true)
  document.addEventListener('submit', (event) => {
    const form = event.target
    const label = `mutation-${formId(form)}`
    updateSafety.begin(label)
    // Existing forms do not all expose their request promise. This is intentionally
    // conservative; new critical workflows should end their exact operation sooner.
    window.setTimeout(() => updateSafety.end(label), 30000)
  }, true)
  const observer = new MutationObserver(() => {
    for (const [form, id] of formIds) {
      if (!form.isConnected) { formIds.delete(form); updateSafety.setDirty(id, false) }
    }
    // Razorpay checkout is rendered in an iframe; never activate an update over it.
    const checkoutOpen = Boolean(document.querySelector('iframe[src*="razorpay"], .razorpay-container'))
    if (checkoutOpen) updateSafety.begin('razorpay-checkout')
    else updateSafety.end('razorpay-checkout')
  })
  observer.observe(document.documentElement, { childList: true, subtree: true })
}
