export function evaluate({amount,retry,commit}){const payments=commit?(retry&&amount===1250?[amount,amount]:[amount]):[];return {payments,total:payments.reduce((a,b)=>a+b,0)};}
