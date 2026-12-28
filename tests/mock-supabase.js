/* Stand-in for Supabase used by the tests: an in-memory database, fake sign-in, and live channels
   that pass messages between tabs with BroadcastChannel. A test can seed it with window.__seed(DB). */
(function(){
  let qn=0; const Q=(q,a)=>({id:'q'+(++qn),q,answers:a,correct:0});
  const DB={
    folders:[{id:'f1',name:'Year 7 Latin',created_at:'2026-11-01'},{id:'f2',name:'Year 8 French',created_at:'2026-11-02'}],
    sets:[
      {id:'s1',owner:'u1',owner_email:'teacher@example.com',folder_id:'f1',title:'CE Level 1 nouns',subject:'latin',tags:['Year 7'],updated_at:'2026-12-20T10:00:00Z',questions:[Q('puella',['girl','boy','queen','table']),Q('rēx',['king','law','thing','road']),Q('amīcus',['friend','enemy','master','slave'])]},
      {id:'s2',owner:'u1',owner_email:'teacher@example.com',folder_id:'f2',title:'Ma famille',subject:'french',tags:['Year 8'],updated_at:'2026-12-19T10:00:00Z',questions:[Q('la sœur',['sister','brother','mother','aunt']),Q('le père',['father','uncle','son','cousin'])]},
      {id:'s3',owner:'u1',owner_email:'teacher@example.com',folder_id:null,title:'Capital cities',subject:null,tags:[],updated_at:'2026-12-18T10:00:00Z',questions:[Q('Capital of France?',['Paris','Lyon','Nice','Lille']),Q('Capital of Kenya?',['Nairobi','Mombasa','Kisumu','Nakuru']),Q('Capital of Peru?',['Lima','Cusco','Quito','La Paz']),Q('Capital of Japan?',['Tokyo','Osaka','Kyoto','Nagoya'])]},
      {id:'s4',owner:'u1',owner_email:'teacher@example.com',folder_id:null,title:'Norman Conquest',subject:'history',tags:['Year 6'],updated_at:'2026-12-17T10:00:00Z',questions:[Q('Year of Hastings?',['1066','1086','1166','1016'])]}
    ],
    admins:[{user_id:'u1'}],teachers:[{user_id:'u1',email:'teacher@example.com',approved:true,agreed_at:'2026-01-01T00:00:00Z'}],allowed_domains:[{domain:'example.com'}],assignments:[],attempts:[],classes:[],class_items:[],favourites:[]
  };
  // Tabs in one test share the database through localStorage, so a host's saves reach the teacher page
  let saved=null; try{saved=JSON.parse(localStorage.getItem('mockdb')||'null')}catch(e){}
  if(saved) Object.assign(DB,saved); else if(window.__seed) window.__seed(DB);
  const store=()=>{try{localStorage.setItem('mockdb',JSON.stringify(DB))}catch(e){}};
  const user={id:'u1',email:'teacher@example.com'}, session={user,access_token:'x'};
  const uid=()=>'id'+Math.random().toString(36).slice(2,10);
  function q(table){
    const f=[]; let single=false, maybe=false, op='select', payload=null, opts={};
    const keep=r=>f.every(fn=>fn(r));
    const run=()=>{
      const T=DB[table]=DB[table]||[]; let rows;
      if(op==='insert'){rows=[].concat(payload).map(o=>Object.assign({id:uid(),created_at:new Date().toISOString()},o));T.push(...rows);window.__inserted=(window.__inserted||[]).concat(rows.map(r=>[table,r]));}
      else if(op==='upsert'){const keys=(opts.onConflict||'id').split(',');rows=[].concat(payload).map(o=>{const old=T.find(r=>keys.every(k=>r[k]==o[k]));if(old){Object.assign(old,o);return old}const n=Object.assign({},o);T.push(n);return n});window.__upserted=(window.__upserted||[]).concat(rows.map(r=>[table,JSON.parse(JSON.stringify(r))]));}
      else if(op==='update'){rows=T.filter(keep);rows.forEach(r=>Object.assign(r,payload));}
      else if(op==='delete'){rows=T.filter(keep);DB[table]=T.filter(r=>!keep(r));}
      else rows=T.filter(keep);
      if(op!=='select') store();
      rows=JSON.parse(JSON.stringify(rows));
      return {data:single||maybe?(rows[0]||null):rows,error:null};
    };
    const p={select(){return p},order(){return p},limit(){return p},
      eq(k,v){f.push(r=>r[k]==v);return p},neq(k,v){f.push(r=>r[k]!=v);return p},in(k,v){f.push(r=>(v||[]).includes(r[k]));return p},
      gt(k,v){f.push(r=>r[k]>v);return p},gte(k,v){f.push(r=>r[k]>=v);return p},lt(k,v){f.push(r=>r[k]<v);return p},lte(k,v){f.push(r=>r[k]<=v);return p},is(k,v){f.push(r=>(r[k]??null)===v);return p},
      single(){single=true;return p},maybeSingle(){maybe=true;return p},
      insert(o){op='insert';payload=o;return p},update(o){op='update';payload=o;return p},upsert(o,x){op='upsert';payload=o;opts=x||{};return p},delete(){op='delete';return p},
      then(a,b){return Promise.resolve().then(run).then(a,b)}};
    return p;
  }
  const chan=(name)=>{const bc=new BroadcastChannel('mock:'+name),hs=[];bc.onmessage=e=>{hs.filter(h=>h.ev===e.data.event).forEach(h=>h.fn({payload:e.data.payload}))};
    const c={on(t,f,fn){hs.push({ev:f&&f.event,fn});return c},subscribe(cb){cb&&setTimeout(()=>cb('SUBSCRIBED'),10);return c},send(m){bc.postMessage({event:m.event,payload:JSON.parse(JSON.stringify(m.payload||{}))});return Promise.resolve('ok')},unsubscribe(){bc.close()},track(){},presenceState(){return{}}};return c};
  window.supabase={createClient(){return{
    auth:{getSession:async()=>({data:{session}}),getUser:async()=>({data:{user}}),onAuthStateChange(cb){setTimeout(()=>cb('SIGNED_IN',session),0);return{data:{subscription:{unsubscribe(){}}}}},signOut:async()=>({}),signInWithPassword:async()=>({error:null})},
    from:q,rpc:async(n)=>({data:n==='pupil_open'?{title:'CE nouns homework',mode:'classic',minutes:10,due_at:'2026-12-31',kind:'set',sets:[DB.hw||DB.sets[0]]}:null,error:null}),channel:chan,removeChannel(){},functions:{invoke:async()=>({data:null,error:null})}
  }}};
})();
