import test from 'node:test'
import assert from 'node:assert/strict'
import {money,minorMoney,stakeMoney} from '../src/currency.ts'
import {getWallet,migrateState,seedState,topUp} from '../src/engine.ts'

test('ILS wallet and stakes display agorot exactly',()=>{
  assert.equal(seedState().currency,'ILS')
  assert.equal(money(425),'₪425.00')
  assert.equal(minorMoney(1),'₪0.01')
  assert.equal(stakeMoney(25),'₪25')
  assert.equal(stakeMoney(12.35),'₪12.35')
})
test('untagged demo adds ILS without changing ledger, other currencies are refused',()=>{
  const s=seedState()
  const {currency,...legacy}=topUp(s,0.01,s.lastNow,'test-ils')
  const migrated=migrateState(legacy)
  assert.deepEqual(migrated,{...legacy,currency:'ILS'})
  assert.equal(getWallet(migrated).available,425.01)
  assert.throws(()=>migrateState({...legacy,currency:'USD'}),/Unsupported wallet currency/)
})
