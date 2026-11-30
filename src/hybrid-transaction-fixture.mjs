// Shared same-author transaction fixture for the two prospective routes.
// No model or candidate execution in input preparation.
import {makeExample} from './quickstart.mjs';
export function transactionFixture(variant='regression'){
 const e=makeExample('transactions',variant);
 const scalar={kind:'SCALAR',source:'OUTPUT',path:['total'],coefficient:1};
 for(const c of e.contract.cases)c.properties.push(
  {id:'amount-balance',op:'linear-conservation',path:[],terms:[scalar],rhs:c.input.commit?c.input.amount:0},
  {id:'ledger-balance',op:'linear-conservation',path:[],terms:[{...scalar,coefficient:-1},{kind:'MOMENT',source:'OUTPUT',path:['payments'],coefficient:1,valuePath:[],keyPath:null,power:0}],rhs:0}
 );
 const severity={kind:'CONSERVATION_RESIDUALS',components:['amount-balance','ledger-balance'].map(id=>({id,unit:'cents',properties:e.contract.cases.map(c=>({caseId:c.id,propertyId:id,range:null}))}))};
 return {...e,severity};
}
export const HYBRID_OVERRIDES=Object.freeze({budget:8,batch:4,maxModelCalls:2,sentinelEvery:4,continueAfterWitness:true,maxInventedModels:2,maxInvariants:2,maxNoValueCalls:3,exploreEvery:4,salt:'hybrid-transaction-demo-v1'});
