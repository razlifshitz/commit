// The demo has one virtual currency. Persist the code alongside integer minor units.
export const currency = 'ILS'
const formatter = new Intl.NumberFormat('en-US',{style:'currency',currency})
export const money = (amount:number) => formatter.format(amount)
export const minorMoney = (agorot:number) => money(agorot/100)
export const stakeMoney = (amount:number) => money(amount).replace(/\.00$/,'')
