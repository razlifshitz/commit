import test from 'node:test'
import assert from 'node:assert/strict'
import {goalIcon} from '../supabase/functions/_shared/goalIcon.ts'

test('goal icons use title words across languages and punctuation', () => {
  for (const [title, icon] of [
    ['Gym','gym'], ['🏋️ GYM 4x/week','gym'], ['ללכת לחדר כושר','gym'],
    ['אימון כוח','gym'], ['Read 20 pages','book'], ['Morning meditation','mind'],
    ['Run 5km','run'], ['Drink water','water'], ['Code daily','code'],
    ['Finish side project','project'], ['Thread cleanup','target'], ['','target'],
  ]) assert.equal(goalIcon(title),icon,title)
})
