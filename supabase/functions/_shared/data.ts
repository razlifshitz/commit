export type Frequency='One-time'|'Daily'|'Specific days'|'Flexible weekly';
export type Verification='Simulated AI'|'Self'|'Friend';
export type Strictness='Flexible'|'Balanced'|'Strict';
export interface Commitment {id:string;title:string;category:string;stake:number;due:string;schedule:string;frequency:Frequency;verification:Verification;strictness:Strictness;status:'active'|'completed'|'upcoming'|'inactive'|'excused';duration:'Fixed end date'|'Indefinite';proof:string;icon:ReturnType<typeof import('./goalIcon.ts').goalIcon>}
