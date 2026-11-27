import { noneOf, ok, suite } from '../harness/assert.mjs'
import { runCompiledScript } from '../harness/run-workflow.mjs'
import { LAUNCH, clean, cont, blocks, stubGlobals, stop, WAITING } from '../harness/stubs.mjs'

export const name = 'what the caller can put in the reply'

const repoint = { replyJson: '{"action":"continue","newDefenses":[],"target":"/r2","goal":"G2"}' }

const rejecting = (replyJson, probe) => ({
  args: { ...LAUNCH },
  reviewersSay: { 1: { A: blocks('M'), B: clean }, default: { A: clean, B: clean } },
  replies: [{ replyJson }, stop],
  probe,
})

export default suite({
  'a reply carrying goal/target continues the review, and the repointed pair reaches reviewers from the next round': async () => {
    const repointed = { prompts: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: { ...LAUNCH },
        reviewersSay: { default: { A: blocks('X'), B: clean } },
        replies: [WAITING, repoint, stop],
        probe: repointed,
      })
    )
    ok(r.status === 'stopped')
    ok(
      repointed.prompts.at(-1).includes('/r2') &&
        repointed.prompts.at(-1).includes('Goal: G2') &&
        repointed.prompts[0].includes('Goal: G\n')
    )
  },

  'an empty target and a non-string goal reject the whole reply, and neither is applied': async () => {
    const badRepoint = { pings: [], prompts: [] }
    const r = await runCompiledScript(
      stubGlobals(rejecting('{"action":"continue","newDefenses":[],"target":"   ","goal":7}', badRepoint))
    )
    ok(r.status === 'stopped')
    ok(badRepoint.prompts.at(-1).includes('Goal: G\n') && badRepoint.prompts.at(-1).includes('/r'))
    ok(
      badRepoint.pings.some((p) => /`target` must be a non-empty string/.test(p)) &&
        badRepoint.pings.some((p) => /`goal` must be a non-empty string/.test(p))
    )
  },

  'runAllReviewers makes the next round run the whole roster, not the priority subset': async () => {
    const askedForAll = { reviewRounds: [] }
    await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: blocks('M'), B: clean } },
        replies: [WAITING, { replyJson: '{"action":"continue","newDefenses":[],"runAllReviewers":true}' }, stop],
        probe: askedForAll,
      })
    )
    const round2 = askedForAll.reviewRounds.filter((c) => c.round === 2).flatMap((c) => c.names)
    ok(round2.includes('A') && round2.includes('B'))
  },

  'a round asked to run all reviewers runs them all, then round 3 runs only the open ones again — one-shot, not sticky':
    async () => {
      // if `Run.takeRunAllReviewers`'s one-shot reset is dropped, the flag goes sticky and B re-runs every round
      const oneShot = { reviewRounds: [] }
      await runCompiledScript(
        stubGlobals({
          args: LAUNCH,
          reviewersSay: { default: { A: blocks('M'), B: clean } },
          replies: [WAITING, { replyJson: '{"action":"continue","newDefenses":[],"runAllReviewers":true}' }, cont, stop],
          probe: oneShot,
        })
      )
      ok(oneShot.reviewRounds.some((c) => c.round === 2 && c.names.includes('B')))
      ok(
        oneShot.reviewRounds.some((c) => c.round === 3 && c.names.includes('A')) &&
          !oneShot.reviewRounds.some((c) => c.round === 3 && c.names.includes('B'))
      )
    },

  'a rejected reply is re-requested at a NEW path and nothing from it is applied': async () => {
    const seen = { pings: [], replyFiles: [], reviewRounds: [] }
    const r = await runCompiledScript(stubGlobals(rejecting('{"action":"continue","runAllReviewers":"yes"}', seen)))
    ok(seen.replyFiles.length >= 2 && seen.replyFiles[1] !== seen.replyFiles[0], 'the correction ping names a fresh reply path')
    ok(seen.pings.some((p) => /NOTHING in it was applied/.test(p)))
    ok(seen.pings.some((p) => /`runAllReviewers` must be true or false/.test(p)))
    ok(r.ignoredReplyFieldCount === undefined, 'the envelope no longer carries an ignored-field tally')
  },

  'an unknown reply field is rejected rather than dropped with a warning': async () => {
    const unknown = { pings: [] }
    const r = await runCompiledScript(stubGlobals(rejecting('{"action":"continue","newDefenses":[],"bogus":1}', unknown)))
    ok(r.status === 'stopped')
    ok(unknown.pings.some((p) => /unknown field\(s\) `bogus` in the reply/.test(p)))
  },

  'maxWaitMinutes is no longer a reply field, so sending one is rejected as unknown': async () => {
    const wait = { pings: [] }
    const r = await runCompiledScript(stubGlobals(rejecting('{"action":"continue","newDefenses":[],"maxWaitMinutes":18}', wait)))
    ok(r.status === 'stopped')
    ok(wait.pings.some((p) => /unknown field\(s\) `maxWaitMinutes` in the reply/.test(p)))
  },

  'a defense missing reviewer or findingTitle is rejected, not silently skipped at ruling': async () => {
    const keyless = { pings: [] }
    const r = await runCompiledScript(
      stubGlobals(rejecting('{"action":"continue","newDefenses":[{"finding":"f","defense":"d"}]}', keyless))
    )
    ok(r.status === 'stopped')
    ok(keyless.pings.some((p) => /`newDefenses` entry 1 → `reviewer` is required/.test(p)))
    ok(keyless.pings.some((p) => /`newDefenses` entry 1 → `findingTitle` is required/.test(p)))
  },

  'a defense with no text is rejected, so no judge is ever handed an empty argument': async () => {
    const blank = { pings: [] }
    const r = await runCompiledScript(
      stubGlobals(rejecting('{"action":"continue","newDefenses":[{"reviewer":"A","findingTitle":"M","finding":"f"}]}', blank))
    )
    ok(r.status === 'stopped')
    ok(blank.pings.some((p) => /`newDefenses` entry 1 → `defense` is required/.test(p)))
  },

  'a defense whose text is only whitespace is rejected too': async () => {
    const empty = { pings: [] }
    const r = await runCompiledScript(
      stubGlobals(rejecting('{"action":"continue","newDefenses":[{"reviewer":"A","findingTitle":"M","defense":"   "}]}', empty))
    )
    ok(r.status === 'stopped')
    ok(empty.pings.some((p) => /`newDefenses` entry 1 → `defense` must be a non-empty string/.test(p)))
  },

  'a field inside a defense that the shape never declared is rejected, the same as one at the top level': async () => {
    const extra = { pings: [] }
    const defense = '{"reviewer":"A","findingTitle":"M","finding":"f","defense":"d","severity":"high"}'
    const r = await runCompiledScript(stubGlobals(rejecting(`{"action":"continue","newDefenses":[${defense}]}`, extra)))
    ok(r.status === 'stopped')
    ok(extra.pings.some((p) => /unknown field\(s\) `severity` in the reply → `newDefenses` entry 1/.test(p)))
  },

  'a defense naming a reviewer outside the roster is rejected, and the correction names the roster': async () => {
    const ghost = { pings: [] }
    const r = await runCompiledScript(
      stubGlobals(
        rejecting(
          '{"action":"continue","newDefenses":[{"reviewer":"GHOST","findingTitle":"M","finding":"f","defense":"d"}]}',
          ghost
        )
      )
    )
    ok(r.status === 'stopped')
    ok(ghost.pings.some((p) => /`newDefenses` entry 1 → `reviewer` must be one of "A", "B", got a string/.test(p)))
    ok(noneOf(ghost.pings, (p) => /GHOST/.test(p)))
  },

  'a valid reply is still applied after an earlier one was rejected': async () => {
    const retried = { reviewRounds: [] }
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: blocks('M'), B: clean } },
        replies: [
          WAITING,
          { replyJson: '{"action":"continue","newDefenses":[],"runAllReviewers":"yes"}' },
          { replyJson: '{"action":"continue","newDefenses":[],"runAllReviewers":true}' },
          stop,
        ],
        probe: retried,
      })
    )
    ok(r.status === 'stopped')
    const round2 = retried.reviewRounds.filter((c) => c.round === 2).flatMap((c) => c.names)
    ok(round2.includes('A') && round2.includes('B'), 'the corrected runAllReviewers took effect')
  },

  'a reply rejected on every attempt ends the review with an envelope naming the round it died in': async () => {
    const r = await runCompiledScript(
      stubGlobals({
        args: LAUNCH,
        reviewersSay: { default: { A: blocks('M'), B: clean } },
        replies: [WAITING],
        faults: { callerRepeatsForever: '{"action":"continue","newDefenses":[],"runAllReviewers":"yes"}' },
      })
    )
    ok(r.status === 'no-reply' && r.round === 1)
  },

  'a correction ping names the offending fields but never the finding or defense text behind them': async () => {
    // auto-mode's classifier fails the run on a quoted finding, and a malformed defense is exactly where
    // that text would otherwise be echoed back.
    const hygiene = { pings: [] }
    await runCompiledScript(
      stubGlobals(
        rejecting(
          '{"action":"continue","newDefenses":[{"reviewer":"A","finding":"SECRET_FINDING","defense":"SECRET_DEFENSE"}],' +
            '"changeSummary":["SECRET_SUMMARY"]}',
          hygiene
        )
      )
    )
    ok(hygiene.pings.some((p) => /`newDefenses` entry 1/.test(p) && /`changeSummary` must be a non-empty string/.test(p)))
    ok(noneOf(hygiene.pings, (p) => /SECRET_FINDING|SECRET_DEFENSE|SECRET_SUMMARY/.test(p)))
  },

  'a blank findingTitle is rejected at the reply, not silently dropped at ruling': async () => {
    const blank = { pings: [] }
    const r = await runCompiledScript(
      stubGlobals(
        rejecting('{"action":"continue","newDefenses":[{"reviewer":"A","findingTitle":"  ","finding":"f","defense":"d"}]}', blank)
      )
    )
    ok(r.status === 'stopped')
    ok(blank.pings.some((p) => /`newDefenses` entry 1 → `findingTitle` must be a non-empty string/.test(p)))
  },

  'a stop reply goes through the same check as any other, and a corrected one still ends the review': async () => {
    const stopping = { pings: [] }
    const r = await runCompiledScript(stubGlobals(rejecting('{"action":"stop","bogus":1}', stopping)))
    ok(stopping.pings.some((p) => /unknown field\(s\) `bogus` in the reply/.test(p)))
    ok(r.status === 'stopped')
  },

  'a stop reply carrying fields that govern the next round is refused, and both ways out are offered': async () => {
    const strayed = { pings: [] }
    const asking = '{"action":"stop","goal":"G2","runAllReviewers":true,"newDefenses":[]}'
    const r = await runCompiledScript(stubGlobals(rejecting(asking, strayed)))
    ok(r.status === 'stopped')
    ok(
      strayed.pings.some(
        (p) =>
          /as a JSON object with action="stop": unknown field\(s\) `goal`, `runAllReviewers`, `newDefenses` in the reply/.test(
            p
          ) && /as a JSON object with action="continue", newDefenses, runAllReviewers, goal, target, changeSummary: /.test(p)
      )
    )
  },
})
