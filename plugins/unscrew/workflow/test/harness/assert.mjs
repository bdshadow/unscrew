let failures = 0
let current = null

export const ok = (cond, label) => {
  if (!cond) failures++
  console.log(`${cond ? 'PASS' : '**FAIL**'} ${label ?? current ?? ''}`)
}

export function suite(tests) {
  return async () => {
    for (const [intent, fn] of Object.entries(tests)) {
      current = intent
      try {
        await fn()
      } catch (err) {
        ok(false, `${intent} threw: ${err && err.message ? err.message : String(err)}`)
      }
    }
    current = null
  }
}

// An empty probe array makes `.every()` true and `!…some()` true, so a regression that ends the run
// before the phase under test would pass the assertion it should fail. These require evidence.
export const allOf = (arr, fn) => arr.length > 0 && arr.every(fn)
export const noneOf = (arr, fn) => arr.length > 0 && !arr.some(fn)

export const failureCount = () => failures

// The case being run, so a failure recorded outside `ok` (a stray schema field, say) can still name it.
export const runningCase = () => current
