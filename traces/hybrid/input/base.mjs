export function evaluate({amount,retry,commit}){return {payments:commit?[amount]:[],total:commit?amount:0};}
