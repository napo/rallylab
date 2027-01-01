// Standard scouting profile: Data Volley 4 manual, version 4.03.13
// (Data Project), supplied by napo. Reference pages: 16 (correlated
// skills / composite coding, efficiency), 50-60 (code syntax, skills,
// shot types, standard evaluation tables pp.54-56, start/end zones
// pp.57-58, extended codes pp.59-60), 68 (normalization, automatic
// codes, home '*' vs away 'a').
//
// This module is the named, documented profile RallyLab codes against.
// Descriptions below are concise Italian paraphrases of the manual's
// standard tables, shown in the UI next to each symbol. A symbol is
// never assigned by RallyLab as a confirmed evaluation: proposals carry
// evidence and reason, stay correctable, and only a human choice
// confirms an evaluation. Contact confirmation and evaluation
// confirmation are separate states.

export const SCOUTING_PROFILE={
 id:'datavolley-standard-4.03.13',
 name:'Data Volley 4 standard (manuale 4.03.13)',
 source:'Manuale Data Volley 4, versione 4.03.13, pagine 16, 50–60, 68',
 principle:'Pochi dati ma certi (p.50): meglio un fondamentale in meno che tanti valutati male. La valutazione è facoltativa; un contatto confermato non è una valutazione confermata.',
};

export const FUNDAMENTALS={
 serve:{code:'S',label:'Battuta'},
 pass:{code:'R',label:'Ricezione'},
 spike:{code:'A',label:'Attacco'},
 block:{code:'B',label:'Muro'},
 dig:{code:'D',label:'Difesa'},
 cover:{code:'D',label:'Copertura',subtype:'C'},
 set:{code:'E',label:'Alzata'},
 freeball:{code:'F',label:'Free ball'},
};

// Standard evaluation tables, manual pp.54-56. Order worst to best.
export const EVALUATIONS={
 serve:{
  '=':{label:'Errore',description:'Palla in rete o fuori, fallo di piedi o di rotazione della squadra in battuta.'},
  '-':{label:'Scadente',description:'La ricezione avversaria è positiva o perfetta.'},
  '!':{label:'Insufficiente',description:'La ricezione avversaria è buona.'},
  '+':{label:'Positiva',description:'La ricezione avversaria è scadente.'},
  '/':{label:'Molto positiva',description:'La ricezione avversaria è molto scadente.'},
  '#':{label:'Punto',description:'Punto diretto: errore di ricezione avversario o palla persa al secondo intervento.'}},
 pass:{
  '=':{label:'Errore',description:'La squadra non riesce a ricevere, perde la palla al secondo tocco o fallo di rotazione.'},
  '/':{label:'Molto scadente',description:'Palla direttamente nel campo avversario o squadra costretta a una free ball.'},
  '-':{label:'Scadente',description:'È possibile un solo attacco obbligato.'},
  '!':{label:'Buona',description:'Palla fuori dai 3 metri: più combinazioni di attacco, ma non tutte.'},
  '+':{label:'Positiva',description:'Palla dentro i 3 metri: più combinazioni di attacco, ma non tutte.'},
  '#':{label:'Perfetta',description:'Palla che consente tutte le combinazioni di attacco.'}},
 spike:{
  '=':{label:'Errore',description:'Palla in rete, palla fuori o invasione.'},
  '/':{label:'Murato',description:'L’avversario mura la palla e guadagna il punto.'},
  '-':{label:'Scadente',description:'Difeso facilmente: l’avversario può contrattaccare.'},
  '!':{label:'Copertura',description:'L’avversario mura e la palla è ripresa in copertura dalla squadra che attacca.'},
  '+':{label:'Positivo',description:'Difeso con difficoltà: l’avversario non riesce a contrattaccare.'},
  '#':{label:'Punto',description:'Attacco vincente.'}},
 block:{
  '=':{label:'Errore',description:'Mani fuori, palla in rete o palla a terra nel proprio campo.'},
  '/':{label:'Invasione',description:'Tocco antenna, tocco rete o invasione di piede.'},
  '-':{label:'Scadente',description:'Non permette una difesa facile.'},
  '!':{label:'Insufficiente',description:'La palla è ripresa in copertura dall’avversario.'},
  '+':{label:'Positivo',description:'Permette una difesa positiva.'},
  '#':{label:'Punto',description:'Muro vincente.'}},
 dig:{
  '=':{label:'Errore',description:'Palla non difesa o che causa la fine dell’azione.'},
  '/':{label:'Molto scadente',description:'La palla va direttamente nel campo avversario.'},
  '-':{label:'Scadente',description:'Difesa o copertura che non consente di costruire un attacco.'},
  '!':{label:'Copertura positiva',description:'Copertura che consente di costruire un’azione di attacco.'},
  '+':{label:'Positiva',description:'Difesa facile che consente di costruire un’azione di attacco.'},
  '#':{label:'Perfetta',description:'Consente di costruire un attacco da una difesa difficile o da un recupero di pallonetto.'}},
 cover:{
  '=':{label:'Errore',description:'Palla non recuperata o che causa la fine dell’azione.'},
  '/':{label:'Molto scadente',description:'La palla va direttamente nel campo avversario.'},
  '-':{label:'Scadente',description:'Copertura che non consente di costruire un’azione di attacco.'},
  '!':{label:'Copertura positiva',description:'Copertura che consente di costruire un’azione di attacco.'},
  '+':{label:'Positiva',description:'Recupero facile che consente di costruire un’azione di attacco.'},
  '#':{label:'Perfetta',description:'Consente di costruire un attacco da un recupero difficile o di pallonetto.'}},
 set:{
  '=':{label:'Errore',description:'Palla in rete o fuori, fallo di alzata o invasione durante l’alzata.'},
  '/':{label:'Molto scadente',description:'La palla va nel campo avversario.'},
  '-':{label:'Scadente',description:'Alzata non tecnicamente precisa, che non agevola l’attacco.'},
  '!':{label:'Personalizzabile',description:'Significato personalizzabile dall’utente nel profilo standard.'},
  '+':{label:'Positiva',description:'L’attacco successivo è con muro a 2 o a 3.'},
  '#':{label:'Perfetta',description:'L’attacco successivo è senza muro o con muro a 1.'}},
 freeball:{
  '=':{label:'Errore',description:'Palla a terra o fuori.'},
  '/':{label:'Molto scadente',description:'Palla nel campo avversario o squadra costretta a una free ball.'},
  '-':{label:'Scadente',description:'È possibile un solo attacco obbligato.'},
  '!':{label:'Sufficiente',description:'Palla fuori dai 3 metri: più combinazioni di attacco, ma non tutte.'},
  '+':{label:'Positiva',description:'Palla dentro i 3 metri: più combinazioni di attacco, ma non tutte.'},
  '#':{label:'Perfetta',description:'Palla che consente tutte le combinazioni di attacco.'}},
};
export const evaluationInfo=(action,symbol)=>EVALUATIONS[action]?.[symbol]??null;
export const evaluationOptions=action=>Object.entries(EVALUATIONS[action]??{})
 .map(([symbol,info])=>({symbol,...info}));

// Start/end zone semantics per skill (manual pp.57-58). Zones are the
// 9-zone court division of the half the code refers to. `allowed` is
// enforced only where the manual restricts the zone; elsewhere any
// 1-9 zone or unknown is accepted and never invented.
const ALL=[1,2,3,4,5,6,7,8,9],BACK=[1,5,6,7,9],NET=[2,3,4];
export const ZONE_SEMANTICS={
 serve:{start:{label:'Zona di partenza battuta',allowed:BACK,description:'Zone di fondo campo da cui parte la battuta (1, 6, 5; 7 = tra 6 e 5, 9 = tra 6 e 1).'},
        end:{label:'Zona di arrivo battuta',allowed:ALL,description:'Zona in cui termina la battuta; se fuori, la più vicina o la proiezione della traiettoria.'}},
 pass:{start:{label:'Zona di provenienza battuta',allowed:BACK,description:'Zona del campo avversario da cui proviene la battuta (1, 6, 5, 7, 9). Non è dove riceve il giocatore.'},
       end:{label:'Zona della ricezione',allowed:ALL,description:'Zona dove viene effettuato il colpo di ricezione.'}},
 spike:{start:{label:'Zona di partenza attacco',allowed:ALL,description:'Zona da cui parte l’attacco.'},
        end:{label:'Zona di arrivo attacco',allowed:ALL,description:'Zona di arrivo (codifica a zone; se errore, la più vicina a dove è terminata la palla).'}},
 block:{start:{label:'Zona del muro',allowed:NET,description:'Zona a rete dove avviene il muro (4, 3, 2).'},
        end:{label:'Zona di arrivo muro',allowed:NET,description:'Le tre zone a rete (4, 3, 2).'}},
 dig:{start:{label:'Zona della difesa',allowed:ALL,description:'Zona dove viene effettuato il colpo di difesa.'},
      end:{label:'Zona di arrivo difesa',allowed:ALL,description:'Zona verso cui va la palla dopo la difesa.'}},
 cover:{start:{label:'Zona della copertura',allowed:ALL,description:'Zona dove viene effettuato il recupero in copertura.'},
        end:{label:'Zona di arrivo copertura',allowed:ALL,description:'Zona verso cui va la palla dopo la copertura.'}},
 set:{start:{label:'Zona dell’alzata',allowed:ALL,description:'Zona dove viene effettuata l’alzata.'},
      end:{label:'Zona di arrivo alzata',allowed:ALL,description:'Zona verso cui viene alzata la palla.'}},
 freeball:{start:{label:'Zona della free ball',allowed:ALL,description:'Zona dove viene effettuato il colpo.'},
           end:{label:'Zona di arrivo free ball',allowed:ALL,description:'Zona verso cui va la palla.'}},
};
export function zoneAllowed(action,which,zone){
 if(zone===null||zone===undefined||zone==='')return true;
 const sem=ZONE_SEMANTICS[action]?.[which];
 if(!sem)return /^[1-9]$/.test(String(zone));
 return sem.allowed.includes(Number(zone));
}
export function zoneError(action,which,zone){
 if(zoneAllowed(action,which,zone))return null;
 const sem=ZONE_SEMANTICS[action][which];
 return `${sem.label}: zona ${zone} non prevista dal profilo standard (ammesse ${sem.allowed.join(', ')}). Lascia ignota o correggi; l’evento resta in JSON/CSV.`;
}

// What is observable at a moment, separate from skill/team/evaluation.
// A reception error can be a missed intervention with no physical
// contact and no attributable athlete: it is still a scouting event,
// never a fabricated touch by the nearest person.
export const OBSERVABLE={
 contact:'Contatto con la palla',
 no_contact:'Mancato intervento / esito senza contatto',
 none:'Nessun evento',
 undetermined:'Non determinabile',
};

// A/B are stable team identities in the project (near/far halves at
// calibration time). Home/away ('*' / 'a', manual p.52/68) is a
// separate match property chosen at export: homeHalf says which of
// A/B is home. Changing home/away never renames A/B or halves.
export const dvwTeamCode=(team,homeHalf)=>team===homeHalf?'*':'a';

// Context window around a moment: default 3 s before and 3 s after,
// independently editable, may extend beyond the rally interval and is
// clamped only by the video limits. Times are project seconds;
// duration is the video duration in the same clock (offset applied by
// the caller when converting to file time).
export function contextWindow(t,{before=3,after=3,duration=null}={}){
 const b=Number.isFinite(before)?Math.max(0,Math.min(30,before)):3;
 const a=Number.isFinite(after)?Math.max(0,Math.min(30,after)):3;
 const start=Math.max(0,t-b);
 const end=duration&&Number.isFinite(duration)?Math.min(duration,t+a):t+a;
 return {start,end,before:b,after:a};
}

// Rows belonging to the selected rally interval. Summary table,
// counts, evaluation chains and CSV/DVW of the rally all use this
// same filter; rows outside stay in the project JSON untouched.
export const inRally=(row,rally)=>!!rally&&row.t>=rally.start&&row.t<=rally.end;
export const rallyRows=(rows,rally)=>(rows||[]).filter(r=>inRally(r,rally));
