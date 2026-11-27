// The workflow's own limits, read out of its source rather than copied, so a test can never assert
// against a number the workflow has since changed.

import { loadDeclaration } from './run-workflow.mjs'

export const MAX_RELAY_FAULTS = await loadDeclaration('MAX_RELAY_FAULTS')
export const MAX_REPLY_RETRIES = await loadDeclaration('MAX_REPLY_RETRIES')
export const MAX_RELAYS_PER_ROUND = await loadDeclaration('MAX_RELAYS_PER_ROUND')
export const MAX_CARRIED_SUMMARY_CHARS = await loadDeclaration('MAX_CARRIED_SUMMARY_CHARS')
