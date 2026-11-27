// Filename order is a build detail, not a contract. If a fragment ever depends on sorting before
// another one, this is what says so — and it is what lets a source file be renamed or moved into a
// different directory without anyone reasoning about what it now sorts against.

import { ok } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { compile, readSources } from '../../build.mjs'
import { LAUNCH, clean, stubGlobals } from '../harness/stubs.mjs'

export const name = 'order independence'

export default async function () {
  const sources = readSources()
  const reversed = compile([...sources].reverse())

  // Nothing runs at load, so the entrypoint call is the only thing that can touch a declaration —
  // and by then every fragment has been evaluated whatever order they were in.
  const noEntrypoint = compile(sources, { entrypoint: false })
  const forbidden = (name) => () => {
    throw new Error(`${name}() ran at load time, outside main()`)
  }
  let loadTimeFault = null
  const loaded = await runCompiledScript(
    {
      args: undefined,
      agent: forbidden('agent'),
      parallel: forbidden('parallel'),
      pipeline: forbidden('pipeline'),
      phase: forbidden('phase'),
      log: forbidden('log'),
    },
    noEntrypoint
  ).catch((err) => {
    loadTimeFault = err
    return null
  })
  ok(!loadTimeFault, `loading the script runs no code of its own${loadTimeFault ? ` (${loadTimeFault.message})` : ''}`)
  ok(loaded === undefined, 'and it produces nothing until the entrypoint is called')

  const normal = await runCompiledScript(stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } } }))
  const shuffled = await runCompiledScript(
    stubGlobals({ args: LAUNCH, reviewersSay: { default: { A: clean, B: clean } } }),
    reversed
  )
  ok(shuffled.status === 'approved', 'the script built with its fragments in reverse order still runs a review')
  ok(JSON.stringify(shuffled) === JSON.stringify(normal), 'and returns the same envelope as the normal build')
}
