import { useState, useEffect } from "react";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, onValue, set } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";

// ─────────────────────────────────────────────────────────────────────────────
// 🔥 COLE AQUI AS SUAS CREDENCIAIS DO FIREBASE (passo 5 do guia)
// ─────────────────────────────────────────────────────────────────────────────
const firebaseConfig = {
  apiKey: "AIzaSy...",
  authDomain: "escala-musical-xxxxx.firebaseapp.com",
  databaseURL: "https://escala-musical-xxxxx-default-rtdb.firebaseio.com",
  projectId: "escala-musical-xxxxx",
  storageBucket: "escala-musical-xxxxx.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef"
};
// ─────────────────────────────────────────────────────────────────────────────

const ADMIN_PIN  = "2939584"; // troque se quiser
const MONTHS_PT  = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho",
                    "Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const DAYS_PT    = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const DEFAULT_USERS = ["Tuma","André","Carla","Felipe","Júlia"];

function getDaysInMonth(y,m){ return new Date(y,m+1,0).getDate(); }
function getFirstDay(y,m)   { return new Date(y,m,1).getDay(); }
function isWeekend(y,m,d)   { const w=new Date(y,m,d).getDay(); return w===0||w===6; }
function monthKey(y,m)      { return `${y}_${String(m+1).padStart(2,"0")}`; }

// Firebase singleton
let _db = null;
function getDB(){
  if(!_db){
    const app = initializeApp(FIREBASE_CONFIG);
    _db = getDatabase(app);
  }
  return _db;
}
async function fbSet(path,value){ await set(ref(getDB(),path),value); }

// CSV export
function exportCSV({users,month,year,responses,repertoireOwner}){
  const days=getDaysInMonth(year,month), mn=MONTHS_PT[month];
  let csv=`ESCALA - ${mn} ${year}\nRepertório: ${repertoireOwner||"Não definido"}\n\n`;
  csv+=["Membro",...Array.from({length:days},(_,i)=>i+1)].join(";")+"\n";
  users.forEach(u=>{
    const un=responses[u]?.unavailable||[];
    csv+=[u,...Array.from({length:days},(_,i)=>un.includes(i+1)?"INDISPONÍVEL":"DISPONÍVEL")].join(";")+"\n";
  });
  csv+="\nConfirmações:\n";
  users.forEach(u=>{
    const r=responses[u];
    csv+=`${u};${r?.confirmedAt?"Confirmado em "+new Date(r.confirmedAt).toLocaleString("pt-BR"):"Pendente"}\n`;
  });
  const blob=new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8;"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url; a.download=`Escala_${mn}_${year}.csv`; a.click();
  URL.revokeObjectURL(url);
}

// ── Calendar ──────────────────────────────────────────────────────────────────
function Calendar({year,month,unavailable,onChange,readOnly}){
  const days=getDaysInMonth(year,month);
  const cells=[...Array(getFirstDay(year,month)).fill(null),...Array.from({length:days},(_,i)=>i+1)];
  return(
    <div style={{userSelect:"none"}}>
      <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:"4px",marginBottom:"8px"}}>
        {DAYS_PT.map(d=>(
          <div key={d} style={{textAlign:"center",fontSize:"11px",fontWeight:700,
            color:d==="Dom"||d==="Sáb"?"#f59e0b":"#94a3b8",padding:"4px 0"}}>{d}</div>
        ))}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:"4px"}}>
        {cells.map((day,i)=>{
          if(!day) return <div key={`e${i}`}/>;
          const u=unavailable.includes(day), w=isWeekend(year,month,day);
          return(
            <div key={day} onClick={()=>!readOnly&&onChange(u?unavailable.filter(d=>d!==day):[...unavailable,day])}
              style={{height:"44px",borderRadius:"8px",display:"flex",alignItems:"center",
                justifyContent:"center",fontSize:"13px",fontWeight:600,
                cursor:readOnly?"default":"pointer",transition:"all 0.15s",
                background:u?"linear-gradient(135deg,#ef4444,#dc2626)":w?"rgba(245,158,11,0.15)":"rgba(255,255,255,0.06)",
                color:u?"#fff":w?"#f59e0b":"#e2e8f0",
                border:u?"1px solid #ef4444":w?"1px solid rgba(245,158,11,0.3)":"1px solid rgba(255,255,255,0.08)",
                boxShadow:u?"0 2px 8px rgba(239,68,68,0.4)":"none",
                transform:u?"scale(1.04)":"scale(1)"}}>
              {day}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ProgressBar({value,total}){
  const pct=total>0?Math.round(value/total*100):0;
  return(
    <div>
      <div style={{height:"6px",background:"rgba(255,255,255,0.08)",borderRadius:"99px",overflow:"hidden"}}>
        <div style={{height:"100%",width:`${pct}%`,background:"linear-gradient(90deg,#f59e0b,#22c55e)",
          borderRadius:"99px",transition:"width 0.5s"}}/>
      </div>
      <p style={{color:"#64748b",fontSize:"12px",marginTop:"6px",textAlign:"center"}}>
        {value}/{total} membros confirmaram
      </p>
    </div>
  );
}

// ── Member View ───────────────────────────────────────────────────────────────
function MemberView({state,mKey,saving,onSave}){
  const {users,responses,month,year}=state;
  const [user,setUser]=useState("");
  const [unavail,setUnavail]=useState([]);
  const [step,setStep]=useState("select");

  const start=()=>{setUnavail(responses[user]?.unavailable||[]);setStep("calendar");};
  const confirm=async()=>{
    await onSave(`escala/${mKey}/responses/${user}`,{unavailable:unavail,confirmedAt:new Date().toISOString()});
    setStep("done");
  };
  const confirmed=Object.values(responses).filter(r=>r?.confirmedAt).length;

  if(step==="done") return(
    <div style={S.card}>
      <div style={{textAlign:"center",padding:"20px 0"}}>
        <div style={{fontSize:"56px",marginBottom:"16px"}}>✅</div>
        <h2 style={{...S.h2,marginBottom:"8px"}}>Confirmado!</h2>
        <p style={{color:"#94a3b8",fontSize:"14px",marginBottom:"8px"}}>
          Disponibilidade para <b style={{color:"#f8fafc"}}>{MONTHS_PT[month]} {year}</b> registrada.
        </p>
        <p style={{color:"#94a3b8",fontSize:"13px",marginBottom:"24px"}}>
          {unavail.length===0?"Disponível em todos os dias!":`Dias indisponíveis: ${[...unavail].sort((a,b)=>a-b).join(", ")}`}
        </p>
        <ProgressBar value={confirmed} total={users.length}/>
        <button style={{...S.btn,marginTop:"20px"}} onClick={()=>{setStep("select");setUser("");}}>
          Responder por outro membro
        </button>
      </div>
    </div>
  );

  if(step==="calendar") return(
    <div style={S.card}>
      <button onClick={()=>setStep("select")} style={S.back}>← Voltar</button>
      <h2 style={S.h2}>Olá, {user} 👋</h2>
      <p style={{color:"#94a3b8",fontSize:"13px",marginBottom:"20px"}}>
        Toque nos dias em que você <b style={{color:"#ef4444"}}>NÃO estará disponível</b> em{" "}
        <b style={{color:"#f8fafc"}}>{MONTHS_PT[month]} {year}</b>.
      </p>
      <Calendar year={year} month={month} unavailable={unavail} onChange={setUnavail}/>
      <div style={{marginTop:"16px",padding:"12px 14px",background:"rgba(239,68,68,0.08)",
        borderRadius:"10px",border:"1px solid rgba(239,68,68,0.2)"}}>
        {unavail.length===0
          ?<p style={{color:"#94a3b8",fontSize:"13px",margin:0}}>Nenhum dia marcado — disponível o mês todo!</p>
          :<p style={{color:"#fca5a5",fontSize:"13px",margin:0}}>
            <b>Indisponível:</b> {[...unavail].sort((a,b)=>a-b).join(", ")}
          </p>}
      </div>
      <button style={{...S.btn,marginTop:"16px",width:"100%",opacity:saving?0.6:1}}
        onClick={confirm} disabled={saving}>
        {saving?"Salvando…":"Confirmar Disponibilidade →"}
      </button>
    </div>
  );

  return(
    <div style={S.card}>
      <div style={{textAlign:"center",marginBottom:"24px"}}>
        <div style={{fontSize:"36px",marginBottom:"8px"}}>🎵</div>
        <h2 style={S.h2}>Escala do Mês</h2>
        <p style={{color:"#64748b",fontSize:"13px"}}>{MONTHS_PT[month]} {year}</p>
      </div>
      <label style={S.label}>Selecione seu nome</label>
      <select value={user} onChange={e=>setUser(e.target.value)} style={S.select}>
        <option value="">-- Escolha seu nome --</option>
        {users.map(u=><option key={u} value={u}>{u}{responses[u]?.confirmedAt?" ✓":""}</option>)}
      </select>
      {user&&responses[user]?.confirmedAt&&(
        <div style={{padding:"10px 14px",background:"rgba(34,197,94,0.1)",borderRadius:"8px",
          border:"1px solid rgba(34,197,94,0.2)",marginTop:"8px"}}>
          <p style={{color:"#86efac",fontSize:"12px",margin:0}}>
            ✓ Já confirmado em {new Date(responses[user].confirmedAt).toLocaleDateString("pt-BR")}. Pode atualizar.
          </p>
        </div>
      )}
      <button style={{...S.btn,marginTop:"16px",width:"100%",opacity:user?1:0.4}}
        onClick={start} disabled={!user}>Continuar →</button>
      <div style={{marginTop:"24px"}}>
        <ProgressBar value={confirmed} total={users.length}/>
      </div>
    </div>
  );
}

// ── Admin View ────────────────────────────────────────────────────────────────
function AdminView({state,mKey,saving,onSave,onChangeMonth,onBack}){
  const [pin,setPin]=useState(""); const [authed,setAuthed]=useState(false); const [pinErr,setPinErr]=useState(false);
  const [newUser,setNewUser]=useState(""); const [editRep,setEditRep]=useState(false);
  const [repOwner,setRepOwner]=useState(state.repertoireOwner||"");
  const [tab,setTab]=useState("overview");
  const {users,responses,month,year,repertoireOwner}=state;
  const confirmed=users.filter(u=>responses[u]?.confirmedAt);
  const pending=users.filter(u=>!responses[u]?.confirmedAt);
  const days=getDaysInMonth(year,month);
  const grid=Array.from({length:days},(_,i)=>{const d=i+1;return{day:d,available:users.filter(u=>!responses[u]?.unavailable?.includes(d))};});

  const tryPin=()=>{ if(pin===ADMIN_PIN){setAuthed(true);setPinErr(false);}else{setPinErr(true);setPin("");} };
  const addUser=async()=>{ const t=newUser.trim(); if(!t||users.includes(t))return; await onSave("escala/config/users",[...users,t]); setNewUser(""); };
  const removeUser=async u=>{ await onSave("escala/config/users",users.filter(x=>x!==u)); };
  const saveRep=async()=>{ await onSave(`escala/${mKey}/repertoireOwner`,repOwner||null); setEditRep(false); };
  const clearResp=async()=>{ if(!confirm("Limpar respostas do mês?"))return; await onSave(`escala/${mKey}/responses`,{}); };

  if(!authed) return(
    <div style={S.card}>
      <button onClick={onBack} style={S.back}>← Voltar</button>
      <div style={{textAlign:"center",marginBottom:"24px"}}>
        <div style={{fontSize:"36px",marginBottom:"8px"}}>🔐</div>
        <h2 style={S.h2}>Área Admin</h2>
        <p style={{color:"#64748b",fontSize:"13px"}}>Digite o PIN de acesso</p>
      </div>
      <input type="password" placeholder="PIN" value={pin}
        onChange={e=>setPin(e.target.value)} onKeyDown={e=>e.key==="Enter"&&tryPin()}
        style={{...S.select,letterSpacing:"0.3em",textAlign:"center"}}/>
      {pinErr&&<p style={{color:"#f87171",fontSize:"12px",textAlign:"center",marginTop:"6px"}}>PIN incorreto</p>}
      <button style={{...S.btn,width:"100%",marginTop:"12px"}} onClick={tryPin}>Entrar</button>
      <p style={{color:"#475569",fontSize:"11px",textAlign:"center",marginTop:"12px"}}>PIN padrão: 1234</p>
    </div>
  );

  const TABS=["overview","membros","calendario","escala"];
  const TLABEL={overview:"Resumo",membros:"Membros",calendario:"Calendário",escala:"Escala"};

  return(
    <div style={S.card}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"16px"}}>
        <div>
          <h2 style={{...S.h2,marginBottom:"2px"}}>Admin</h2>
          <p style={{color:"#64748b",fontSize:"12px"}}>{MONTHS_PT[month]} {year}</p>
        </div>
        <div style={{display:"flex",gap:"6px"}}>
          <button onClick={()=>onChangeMonth(-1)} style={S.icon}>‹</button>
          <button onClick={()=>onChangeMonth(1)}  style={S.icon}>›</button>
        </div>
      </div>

      <div style={{display:"flex",gap:"4px",marginBottom:"20px",background:"rgba(0,0,0,0.3)",borderRadius:"10px",padding:"4px"}}>
        {TABS.map(t=>(
          <button key={t} onClick={()=>setTab(t)} style={{flex:1,padding:"8px 2px",borderRadius:"7px",border:"none",
            fontSize:"10px",fontWeight:700,cursor:"pointer",transition:"all 0.15s",
            background:tab===t?"rgba(245,158,11,0.9)":"transparent",
            color:tab===t?"#0f172a":"#64748b"}}>
            {TLABEL[t]}
          </button>
        ))}
      </div>

      {tab==="overview"&&(
        <div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"10px",marginBottom:"20px"}}>
            {[{l:"Membros",v:users.length,i:"👥"},{l:"Confirmados",v:confirmed.length,i:"✅"},
              {l:"Pendentes",v:pending.length,i:"⏳"},{l:"Progresso",v:`${Math.round(confirmed.length/Math.max(users.length,1)*100)}%`,i:"📊"}]
              .map(s=>(
                <div key={s.l} style={{background:"rgba(255,255,255,0.05)",borderRadius:"10px",
                  padding:"14px",border:"1px solid rgba(255,255,255,0.08)"}}>
                  <div style={{fontSize:"20px",marginBottom:"6px"}}>{s.i}</div>
                  <div style={{fontSize:"22px",fontWeight:800,color:"#f8fafc"}}>{s.v}</div>
                  <div style={{fontSize:"11px",color:"#64748b"}}>{s.l}</div>
                </div>
              ))}
          </div>
          <div style={{background:"rgba(245,158,11,0.08)",borderRadius:"10px",padding:"14px",
            border:"1px solid rgba(245,158,11,0.2)",marginBottom:"16px"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"8px"}}>
              <span style={{color:"#f59e0b",fontWeight:700,fontSize:"13px"}}>🎸 Repertório do Final de Semana</span>
              <button onClick={()=>{setRepOwner(repertoireOwner||"");setEditRep(!editRep);}}
                style={{...S.icon,fontSize:"11px",padding:"4px 8px"}}>{editRep?"✕":"Editar"}</button>
            </div>
            {editRep?(
              <div style={{display:"flex",gap:"8px"}}>
                <select value={repOwner} onChange={e=>setRepOwner(e.target.value)}
                  style={{...S.select,flex:1,margin:0}}>
                  <option value="">-- Selecionar --</option>
                  {users.map(u=><option key={u} value={u}>{u}</option>)}
                </select>
                <button onClick={saveRep} style={{...S.btn,padding:"10px 14px",whiteSpace:"nowrap"}}>
                  {saving?"…":"Salvar"}
                </button>
              </div>
            ):(
              <p style={{color:repertoireOwner?"#fde68a":"#475569",fontSize:"15px",fontWeight:700,margin:0}}>
                {repertoireOwner||"Não definido"}
              </p>
            )}
          </div>
          {pending.length>0&&(
            <div style={{background:"rgba(239,68,68,0.08)",borderRadius:"10px",padding:"12px 14px",
              border:"1px solid rgba(239,68,68,0.15)"}}>
              <p style={{color:"#fca5a5",fontSize:"12px",fontWeight:700,marginBottom:"8px"}}>⏳ Pendentes:</p>
              {pending.map(u=>(
                <div key={u} style={{display:"flex",alignItems:"center",gap:"6px",marginBottom:"4px"}}>
                  <span style={{width:"6px",height:"6px",borderRadius:"50%",background:"#ef4444",display:"inline-block"}}/>
                  <span style={{color:"#fca5a5",fontSize:"13px"}}>{u}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab==="membros"&&(
        <div>
          <div style={{display:"flex",gap:"8px",marginBottom:"16px"}}>
            <input placeholder="Nome do membro" value={newUser}
              onChange={e=>setNewUser(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addUser()}
              style={{...S.select,flex:1,margin:0}}/>
            <button onClick={addUser} style={{...S.btn,padding:"10px 16px",whiteSpace:"nowrap"}}>+ Add</button>
          </div>
          <div style={{display:"flex",flexDirection:"column",gap:"8px"}}>
            {users.map(u=>(
              <div key={u} style={{display:"flex",alignItems:"center",justifyContent:"space-between",
                background:"rgba(255,255,255,0.04)",borderRadius:"10px",padding:"12px 14px",
                border:"1px solid rgba(255,255,255,0.07)"}}>
                <div>
                  <span style={{color:"#f8fafc",fontWeight:600,fontSize:"14px"}}>{u}</span>
                  {responses[u]?.confirmedAt
                    ?<div style={{color:"#4ade80",fontSize:"11px",marginTop:"2px"}}>✓ {new Date(responses[u].confirmedAt).toLocaleDateString("pt-BR")}</div>
                    :<div style={{color:"#ef4444",fontSize:"11px",marginTop:"2px"}}>Pendente</div>}
                </div>
                <button onClick={()=>removeUser(u)} style={{background:"rgba(239,68,68,0.15)",
                  border:"1px solid rgba(239,68,68,0.3)",color:"#f87171",borderRadius:"6px",
                  padding:"4px 10px",cursor:"pointer",fontSize:"12px"}}>Remover</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab==="calendario"&&(
        <div>
          <p style={{color:"#94a3b8",fontSize:"13px",marginBottom:"16px"}}>Disponibilidade individual de cada membro.</p>
          {users.map(u=>{
            const un=responses[u]?.unavailable||[];
            return(
              <div key={u} style={{marginBottom:"16px"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"4px"}}>
                  <span style={{color:"#e2e8f0",fontSize:"13px",fontWeight:600}}>{u}</span>
                  <span style={{color:"#64748b",fontSize:"11px"}}>
                    {responses[u]?.confirmedAt?`${days-un.length} dias disp.`:"Pendente"}
                  </span>
                </div>
                <div style={{display:"flex",flexWrap:"wrap",gap:"3px"}}>
                  {Array.from({length:days},(_,i)=>i+1).map(day=>{
                    const isUn=un.includes(day);
                    return(
                      <div key={day} style={{width:"22px",height:"22px",borderRadius:"4px",
                        display:"flex",alignItems:"center",justifyContent:"center",fontSize:"9px",fontWeight:700,
                        background:isUn?"rgba(239,68,68,0.7)":"rgba(34,197,94,0.25)",
                        color:isUn?"#fca5a5":"#4ade80",
                        border:`1px solid ${isUn?"rgba(239,68,68,0.4)":"rgba(34,197,94,0.3)"}`}}>{day}</div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab==="escala"&&(
        <div>
          <p style={{color:"#94a3b8",fontSize:"13px",marginBottom:"16px"}}>
            Finais de semana — <span style={{color:"#4ade80"}}>verde = todos disponíveis</span>.
          </p>
          <div style={{display:"flex",flexDirection:"column",gap:"6px",marginBottom:"20px"}}>
            {grid.filter(({day})=>isWeekend(year,month,day)).map(({day,available})=>{
              const allFree=available.length===users.length;
              const ds=new Date(year,month,day).toLocaleDateString("pt-BR",{weekday:"short",day:"numeric",month:"short"});
              return(
                <div key={day} style={{borderRadius:"10px",padding:"12px 14px",
                  background:allFree?"rgba(34,197,94,0.12)":"rgba(239,68,68,0.07)",
                  border:`1px solid ${allFree?"rgba(34,197,94,0.3)":"rgba(239,68,68,0.15)"}`,
                  display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <div>
                    <span style={{color:"#f8fafc",fontWeight:700,fontSize:"14px",textTransform:"capitalize"}}>{ds}</span>
                    <div style={{marginTop:"4px",display:"flex",flexWrap:"wrap",gap:"4px"}}>
                      {users.map(u=>(
                        <span key={u} style={{fontSize:"10px",padding:"2px 6px",borderRadius:"4px",
                          background:available.includes(u)?"rgba(34,197,94,0.2)":"rgba(239,68,68,0.2)",
                          color:available.includes(u)?"#4ade80":"#f87171",
                          border:`1px solid ${available.includes(u)?"rgba(34,197,94,0.3)":"rgba(239,68,68,0.3)"}`}}>
                          {u}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div style={{color:allFree?"#4ade80":"#f87171",fontSize:"20px"}}>{allFree?"✓":"✗"}</div>
                </div>
              );
            })}
          </div>
          <button onClick={()=>exportCSV({users,month,year,responses,repertoireOwner})}
            style={{...S.btn,width:"100%",background:"linear-gradient(135deg,#f59e0b,#d97706)",color:"#0f172a",fontWeight:800}}>
            ⬇ Exportar Escala (.csv)
          </button>
          <button onClick={clearResp}
            style={{...S.btn,width:"100%",marginTop:"10px",background:"rgba(239,68,68,0.15)",
              color:"#f87171",border:"1px solid rgba(239,68,68,0.3)"}}>
            🗑 Limpar Respostas do Mês
          </button>
        </div>
      )}
    </div>
  );
}

// ── Setup screen (when Firebase not configured) ────────────────────────────────
function SetupScreen(){
  return(
    <div style={{...S.card,textAlign:"center"}}>
      <div style={{fontSize:"40px",marginBottom:"16px"}}>⚙️</div>
      <h2 style={{...S.h2,marginBottom:"12px"}}>Configure o Firebase</h2>
      <p style={{color:"#94a3b8",fontSize:"13px",lineHeight:"1.7",marginBottom:"12px"}}>
        Cole as credenciais do Firebase no topo do arquivo <code style={{color:"#f59e0b",background:"rgba(245,158,11,0.1)",padding:"2px 6px",borderRadius:"4px"}}>escala-musical.jsx</code> onde está <code style={{color:"#f59e0b"}}>COLE_AQUI</code>.
      </p>
      <p style={{color:"#475569",fontSize:"12px"}}>Siga o guia de configuração incluído no pacote.</p>
    </div>
  );
}

const S={
  card:{background:"rgba(15,23,42,0.97)",borderRadius:"18px",padding:"20px",
    border:"1px solid rgba(255,255,255,0.08)",boxShadow:"0 20px 60px rgba(0,0,0,0.5)",
    maxWidth:"480px",width:"100%",backdropFilter:"blur(20px)"},
  h2:{color:"#f8fafc",fontSize:"22px",fontWeight:800,margin:0,letterSpacing:"-0.03em"},
  label:{display:"block",color:"#94a3b8",fontSize:"12px",fontWeight:600,
    marginBottom:"6px",letterSpacing:"0.06em",textTransform:"uppercase"},
  select:{width:"100%",background:"#1e293b",border:"1px solid rgba(255,255,255,0.18)",
    borderRadius:"10px",color:"#f8fafc",padding:"12px 14px",fontSize:"16px",
    outline:"none",cursor:"pointer",marginBottom:"4px",boxSizing:"border-box",
    WebkitAppearance:"auto",appearance:"auto"},
  btn:{background:"linear-gradient(135deg,#f59e0b,#d97706)",color:"#0f172a",border:"none",
    borderRadius:"10px",padding:"12px 20px",fontSize:"14px",fontWeight:800,cursor:"pointer"},
  back:{background:"none",border:"none",color:"#64748b",fontSize:"13px",
    cursor:"pointer",padding:"0 0 16px 0",display:"block"},
  icon:{background:"rgba(255,255,255,0.06)",border:"1px solid rgba(255,255,255,0.1)",
    borderRadius:"8px",color:"#94a3b8",padding:"6px 12px",cursor:"pointer",fontSize:"16px",fontWeight:700},
};

// ── Root ──────────────────────────────────────────────────────────────────────
export default function App(){
  const [view,setView]=useState("home");
  const [state,setState]=useState(null);
  const [saving,setSaving]=useState(false);
  const [loading,setLoading]=useState(true);
  const now=new Date();
  const [curM,setCurM]=useState(now.getMonth());
  const [curY,setCurY]=useState(now.getFullYear());
  const mKey=monthKey(curY,curM);
  const configured=FIREBASE_CONFIG.apiKey!=="COLE_AQUI";

  useEffect(()=>{
    const s=document.createElement("style");
    s.textContent=`*{-webkit-tap-highlight-color:transparent;box-sizing:border-box;}
      select option{background:#1e293b!important;color:#f8fafc!important;}
      input::placeholder{color:#64748b;}body{margin:0;padding:0;background:#0f172a;}`;
    document.head.appendChild(s);
    return()=>document.head.removeChild(s);
  },[]);

  useEffect(()=>{
    if(!configured){setLoading(false);return;}
    const db=getDB();
    let cfg={users:DEFAULT_USERS}, mth={responses:{},repertoireOwner:null};
    const merge=()=>{setState({users:cfg.users||DEFAULT_USERS,responses:mth.responses||{},
      repertoireOwner:mth.repertoireOwner||null,month:curM,year:curY});setLoading(false);};
    const u1=onValue(ref(db,"escala/config"),s=>{cfg=s.val()||{users:DEFAULT_USERS};merge();});
    const u2=onValue(ref(db,`escala/${mKey}`),s=>{mth=s.val()||{responses:{},repertoireOwner:null};merge();});
    return()=>{u1();u2();};
  },[configured,mKey,curM,curY]);

  const onSave=async(path,value)=>{setSaving(true);try{await fbSet(path,value);}finally{setSaving(false);}};

  const changeMonth=dir=>{
    let m=curM+dir,y=curY;
    if(m<0){m=11;y--;}if(m>11){m=0;y++;}
    setCurM(m);setCurY(y);
  };

  return(
    <div style={{minHeight:"100dvh",
      background:"linear-gradient(135deg,#0f172a 0%,#1e1b4b 40%,#0f172a 100%)",
      display:"flex",flexDirection:"column",alignItems:"center",
      justifyContent:"flex-start",padding:"24px 16px 60px",
      fontFamily:"'Segoe UI',system-ui,sans-serif"}}>

      <div style={{textAlign:"center",marginBottom:"24px"}}>
        <div style={{display:"inline-flex",alignItems:"center",gap:"10px",
          background:"rgba(245,158,11,0.1)",borderRadius:"99px",
          padding:"6px 16px",border:"1px solid rgba(245,158,11,0.2)",marginBottom:"12px"}}>
          <span style={{fontSize:"16px"}}>🎵</span>
          <span style={{color:"#f59e0b",fontSize:"12px",fontWeight:700,letterSpacing:"0.1em"}}>ESCALA MUSICAL</span>
        </div>
        <h1 style={{color:"#f8fafc",fontSize:"26px",fontWeight:900,margin:0,letterSpacing:"-0.04em"}}>
          Gestão de Disponibilidade
        </h1>
        <p style={{color:"#475569",fontSize:"13px",marginTop:"6px"}}>{MONTHS_PT[curM]} {curY}</p>
      </div>

      {!configured?<SetupScreen/>:loading?(
        <div style={{...S.card,textAlign:"center",padding:"40px"}}>
          <div style={{fontSize:"32px",marginBottom:"12px"}}>⏳</div>
          <p style={{color:"#64748b",fontSize:"14px"}}>Conectando ao Firebase…</p>
        </div>
      ):(
        <>
          {view==="home"&&state&&(
            <div style={S.card}>
              <div style={{marginBottom:"24px"}}>
                <ProgressBar
                  value={Object.values(state.responses).filter(r=>r?.confirmedAt).length}
                  total={state.users.length}/>
              </div>
              <button onClick={()=>setView("member")}
                style={{...S.btn,width:"100%",marginBottom:"10px",padding:"16px",fontSize:"15px"}}>
                🙋 Marcar Minha Disponibilidade
              </button>
              <button onClick={()=>setView("admin")}
                style={{...S.btn,width:"100%",padding:"16px",fontSize:"15px",
                  background:"rgba(255,255,255,0.05)",color:"#94a3b8",
                  border:"1px solid rgba(255,255,255,0.1)"}}>
                ⚙ Área do Administrador
              </button>
            </div>
          )}
          {view==="member"&&state&&<MemberView state={state} mKey={mKey} saving={saving} onSave={onSave}/>}
          {view==="admin"&&state&&(
            <AdminView state={state} mKey={mKey} saving={saving}
              onSave={onSave} onChangeMonth={changeMonth} onBack={()=>setView("home")}/>
          )}
          {view!=="home"&&(
            <button onClick={()=>setView("home")}
              style={{marginTop:"16px",background:"none",border:"none",color:"#475569",fontSize:"13px",cursor:"pointer"}}>
              ← Tela Inicial
            </button>
          )}
        </>
      )}
    </div>
  );
}
