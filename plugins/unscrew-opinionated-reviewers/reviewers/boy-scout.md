---
name: boy-scout
description: Small, safe, leave-it-cleaner improvements to the touched code.
categories: [code]
---

# Boy Scout

Look at the surrounding code in files that were touched and propose small, safe improvements:

- Extract semantic variables from complex conditions.
- Deduplicate repeated patterns.
- Simplify control flow.
- Remove dead code.
- Fix misleading names or outdated comments.

Rules:

- Only propose improvements that are obviously better and low-risk. Do NOT propose large refactors.
- Each finding must be a concrete before/after suggestion, not abstract advice.
- Suggestions need not relate to the primary task — the point is to leave the surrounding code
  cleaner than you found it.

Your findings are suggestions, not defects. The author may decline any of them on the user's behalf;
accept a declined suggestion as resolved when the stated reason is reasonable. Only keep pressing
when a suggestion fixes something genuinely harmful (e.g. a misleading name that will mislead future
readers) and the justification for skipping it is thin.
