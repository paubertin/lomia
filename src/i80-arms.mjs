// I80 predeclared interventions. All share the independent oracle and scorer.
export const ARMS=Object.freeze(['MATH_ONLY','LLM_SELECTION','HYBRID_STATIC','HYBRID_ADAPTIVE','INVENTION','GOAL_CERTIFICATION']);
const need=(v,m)=>{if(!v)throw Error(m);};
export function armFeatures(arm){
 need(ARMS.includes(arm),'I80 arm');
 return {llm:arm!=='MATH_ONLY',selectionOnly:arm==='LLM_SELECTION',adaptive:['HYBRID_ADAPTIVE','INVENTION','GOAL_CERTIFICATION'].includes(arm),invention:['INVENTION','GOAL_CERTIFICATION'].includes(arm),goal:arm==='GOAL_CERTIFICATION'};
}
export function validateArm(o){
 const f=armFeatures(o.arm);
 need(o.sentinels.continueAfterWitness===true&&o.sentinels.targetWidth===null,'I80 fixed budget/no outcome stop');
 need(f.llm?o.maxModelCalls>0:o.maxModelCalls===0,'I80 model call cap');
 need(f.invention?o.goal.maxInventedModels>0&&o.structure.maxInvariants>0:o.goal.maxInventedModels===0&&o.structure.maxInvariants===0,'I80 invention isolation');
 return f;
}
