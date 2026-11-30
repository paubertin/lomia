// The host accepts only the exact canonical, bounded observation envelope.
export function parseWorkerRows(raw,count){
 if(typeof raw!=='string'||Buffer.byteLength(raw)>60*1024+1||!Number.isSafeInteger(count)||count<1||count>64)throw Error('invalid worker protocol');
 const rows=JSON.parse(raw);
 if(!Array.isArray(rows)||rows.length!==count||JSON.stringify(rows)+'\n'!==raw)throw Error('invalid worker protocol');
 for(const row of rows){
  if(!row||typeof row!=='object'||Array.isArray(row)||!Object.hasOwn(row,'ok'))throw Error('invalid worker row');
  const keys=Object.keys(row);
  if(row.ok===false&&keys.length===1)continue;
  if(row.ok===true&&keys.length===2&&Object.hasOwn(row,'value')&&
    (typeof row.value==='string'||typeof row.value==='boolean'||typeof row.value==='number'&&Number.isFinite(row.value)))continue;
  throw Error('invalid worker row');
 }
 return rows;
}
