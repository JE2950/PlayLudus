/* Stand-in for Supabase used by the tests: an in-memory database, fake sign-in, and live channels
   that pass messages between tabs with BroadcastChannel. A test can seed it with window.__seed(DB). */
(function(){
  const Q=(q,a)=>({id:'q'+Math.random().toString(36).slice(2,7),q,answers:a,correct:0});
  const DB={
    folders:[{id:'f1',name:'Year 7 Latin',created_at:'2026-11-01'},{id:'f2',name:'Year 8 French',created_at:'2026-11-02'}],
    sets:[
      {id:'s1',owner:'u1',owner_email:'teacher@example.com',folder_id:'f1',title:'CE Level 1 nouns',subject:'latin',tags:['Year 7'],updated_at:'2026-12-20T10:00:00Z',questions:[Q('puella',['girl','boy','queen','table']),Q('rēx',['king','law','thing','road']),Q('amīcus',['friend','enemy','master','slave'])]},
      {id:'s2',owner:'u1',owner_email:'teacher@example.com',folder_id:'f2',title:'Ma famille',subject:'french',tags:['Year 8'],updated_at:'2026-12-19T10:00:00Z',questions:[Q('la sœur',['sister','brother','mother','aunt']),Q('le père',['father','uncle','son','cousin'])]},
      {id:'s3',owner:'u1',owner_email:'teacher@example.com',folder_id:null,title:'Capital cities',subject:null,tags:[],updated_at:'2026-12-18T10:00:00Z',questions:[Q('Capital of France?',['Paris','Lyon','Nice','Lille']),Q('Capital of Kenya?',['Nairobi','Mombasa','Kisumu','Nakuru']),Q('Capital of Peru?',['Lima','Cusco','Quito','La Paz']),Q('Capital of Japan?',['Tokyo','Osaka','Kyoto','Nagoya'])]},
      {id:'s4',owner:'u1',owner_email:'teacher@example.com',folder_id:null,title:'Norman Conquest',subject:'history',tags:['Year 6'],updated_at:'2026-12-17T10:00:00Z',questions:[Q('Year of Hastings?',['1066','1086','1166','1016'])]}
    ],
    admins:[{user_id:'u1'}],assignments:[],attempts:[]
  };
  if(window.__seed) window.__seed(DB);
  const user={id:'u1',email:'teacher@example.com'}, session={user,access_token:'x'};
  function q(table){
    let rows=(DB[table]||[]).slice(), single=false, maybe=false;
    const res=()=>({data:single?(rows[0]||null):maybe?(rows[0]||null):rows,error:null});
    const p={select(){return p},order(){return p},limit(){return p},eq(k,v){rows=rows.filter(r=>r[k]==v);return p},in(){return p},neq(){return p},is(){return p},
      single(){single=true;return p},maybeSingle(){maybe=true;return p},insert(o){const row=Object.assign({id:'id'+Math.random().toString(36).slice(2,8),created_at:new Date().toISOString()},o);(DB[table]=DB[table]||[]).push(row);window.__inserted=(window.__inserted||[]).concat([[table,row]]);rows=[row];return p},update(){return p},upsert(){return p},delete(){return p},
      then(a,b){return Promise.resolve(res()).then(a,b)}};
    return p;
  }
  const chan=(name)=>{const bc=new BroadcastChannel('mock:'+name),hs=[];bc.onmessage=e=>{hs.filter(h=>h.ev===e.data.event).forEach(h=>h.fn({payload:e.data.payload}))};
    const c={on(t,f,fn){hs.push({ev:f&&f.event,fn});return c},subscribe(cb){cb&&setTimeout(()=>cb('SUBSCRIBED'),10);return c},send(m){bc.postMessage({event:m.event,payload:JSON.parse(JSON.stringify(m.payload||{}))});return Promise.resolve('ok')},unsubscribe(){bc.close()},track(){},presenceState(){return{}}};return c};
  window.supabase={createClient(){return{
    auth:{getSession:async()=>({data:{session}}),getUser:async()=>({data:{user}}),onAuthStateChange(cb){setTimeout(()=>cb('SIGNED_IN',session),0);return{data:{subscription:{unsubscribe(){}}}}},signOut:async()=>({}),signInWithPassword:async()=>({error:null})},
    from:q,rpc:async(n)=>({data:n==='pupil_open'?{title:'CE nouns homework',mode:'classic',minutes:10,due_at:'2026-12-31',kind:'set',sets:[DB.hw||DB.sets[0]]}:null,error:null}),channel:chan,removeChannel(){},functions:{invoke:async()=>({data:null,error:null})}
  }}};
})();
