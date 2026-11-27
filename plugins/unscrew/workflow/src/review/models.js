const MODEL_RANK = { sonnet: 1, opus: 2, fable: 3 }

const RANK_MODEL = Object.fromEntries(Object.entries(MODEL_RANK).map(([m, r]) => [r, m]))

const Models = {
  DEFAULT: 'opus',

  choices() {
    return Object.keys(MODEL_RANK)
  },

  underCeiling(reviewerModel, ceiling) {
    const targetRank = MODEL_RANK[reviewerModel]
    const ceilingRank = MODEL_RANK[ceiling]
    return RANK_MODEL[Math.min(targetRank, ceilingRank)]
  },
}
