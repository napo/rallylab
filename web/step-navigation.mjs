// Pure rules for moving between the eight visible steps and for the
// touch-review keyboard shortcuts.
export const STEP_TARGETS=['video','frame','calibrate','person','ball','rally','touches','summary'];

// A step opens only when what it needs is already there; nothing is
// confirmed or computed just by looking at the list of steps.
export function reachableSteps({matched=false,hasFrame=false,calibrated=false,touches=0}={}){
 return [true,matched,matched&&hasFrame,matched&&calibrated,matched&&calibrated,matched&&calibrated,
  matched&&calibrated&&touches>0,matched&&calibrated&&touches>0];
}

const ANSWERS={1:'yes',2:'no_contact',3:'no',4:'undetermined'};
// Returns the command for a key, or null. Typing in a field and keys
// that already activate the focused button are never intercepted.
export function touchShortcut({key,ctrlKey,metaKey,altKey,repeat,tag='',editable=false}={}){
 if(ctrlKey||metaKey||altKey||editable||['INPUT','SELECT','TEXTAREA'].includes(tag))return null;
 if((key==='Enter'||key===' ')&&['BUTTON','SUMMARY','A'].includes(tag))return null;
 if(key==='ArrowLeft')return {type:'frame',delta:-1};
 if(key==='ArrowRight')return {type:'frame',delta:1};
 if(repeat)return null;
 if(ANSWERS[key])return {type:'answer',value:ANSWERS[key]};
 if(key==='Enter')return {type:'save'};
 if(key===' ')return {type:'play'};
 if(key==='c'||key==='C')return {type:'context'};
 if(key==='s'||key==='S')return {type:'skip'};
 return null;
}

// Plain explanation for a failed job; the original text stays available
// under "Dettagli tecnici" and in the console.
export function friendlyJobError(error){
 const text=String(error?.message??error??'');
 if(/fetch|import|network|load failed|http \d|status \d|offline/i.test(text))return 'Non riesco a scaricare il modello di analisi. Controlla la connessione e riprova.';
 if(/sha-?256|checksum|integrit/i.test(text))return 'Il modello scaricato non è integro. Riprova il download.';
 if(/memory|allocation|quota/i.test(text))return 'Memoria non sufficiente. Chiudi altri programmi o schede e riprova.';
 return 'L’analisi si è fermata per un errore. Riprova; se si ripete, guarda i dettagli tecnici.';
}
