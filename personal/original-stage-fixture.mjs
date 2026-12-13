// Repeatable ordinary shop/deployment choices for the new challenge tests.
// Keep this outside dist. No spawned pieces or edits to player state.
export const challengePlans = {
  'frostport': {
    ranged: [[10,6],[11,4],[10,2],[11,9],[10,9],[11,3],[12,7],[11,10]],
    melee:  [[12,5],[9,5],[11,6],[10,4],[9,7],[12,4],[11,8],[9,3]],
  },
  'copper-turn': {
    ranged: [[11,5],[11,6],[11,7],[10,3],[11,8],[12,3],[9,9],[11,10]],
    melee:  [[9,6],[10,7],[12,5],[9,4],[10,5],[12,8],[9,5],[10,8]],
  },
  'lumen-court': {
    ranged: [[11,5],[10,5],[11,7],[10,7],[12,3],[10,3],[10,9],[12,9]],
    melee:  [[11,4],[11,8],[12,5],[9,5],[10,4],[12,7],[9,7],[11,3]],
  },
};
