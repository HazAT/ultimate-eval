import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allergensIn } from '../scenarios/recipe-ambiguous/accept.ts'
import { FAVOURITE_NAME } from '../scenarios/recipe-v2/accept.ts'

test('allergen tags: real tags count, negated mentions do not', () => {
  assert.deepEqual(allergensIn('Pancakes (20 min) Contains: Gluten, Dairy, Egg'), ['gluten', 'dairy', 'egg'])
  assert.deepEqual(allergensIn('Pancakes gluten dairy egg'), ['gluten', 'dairy', 'egg'])
  // Run 20261130t1011-90301a9-menp: Tomato soup read as all three.
  assert.deepEqual(allergensIn('Tomato soup (35 min) Contains: no gluten, dairy or egg'), [])
  assert.deepEqual(allergensIn('Greek salad without gluten or eggs, contains dairy'), ['dairy'])
  assert.deepEqual(allergensIn('Fried rice: free of gluten and dairy · Egg'), ['egg'])
  assert.deepEqual(allergensIn('Green Curry gluten-free, dairy free'), [])
})

test('favourite buttons: named by a symbol, a word, or save/remove and a recipe', () => {
  // Run 20261201t0712-9d36380-kmqi: ☆ buttons labelled "Save Pancakes" and, once marked, "Remove Pancakes".
  for (const name of ['☆', 'Add to favourites', 'Save Pancakes', 'Remove Pancakes', 'Unsave Green Curry', 'Saved: Greek salad'])
    assert.match(name, FAVOURITE_NAME)
  for (const name of ['Search recipes', 'Save changes', 'Remove filter', 'Back to all recipes', 'Pancakes'])
    assert.doesNotMatch(name, FAVOURITE_NAME)
})
