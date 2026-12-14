import React,{useEffect,useState,useCallback,useRef} from 'react';
import {NavLink,Outlet,useNavigate} from 'react-router-dom';
import {LayoutDashboard,Sparkles,History,LibraryBig,GraduationCap,MessagesSquare,UsersRound,ShieldCheck,UserCircle,Bell,LogOut,Menu,Wifi,WifiOff,PanelLeftClose,Sun,Moon,BookOpen,ChevronRight,RefreshCw} from 'lucide-react';
import {io} from 'socket.io-client';
import {useAuth} from '../context/AuthContext';
import {api,patch,post,currentToken} from '../api/client';
import {pendingQuestions,removeOfflineQuestion} from '../offline/store';
import {drainPendingQuestions} from '../offline/sync.mjs';
import {LANGUAGES,t} from '../i18n';
const studentLinks=[['/dashboard',LayoutDashboard,'dashboard'],['/ask',Sparkles,'ask'],['/history',History,'history'],['/documents',LibraryBig,'documents'],['/quizzes',GraduationCap,'quizzes'],['/forum',MessagesSquare,'forum']];
const teacherLinks=[['/teacher',LayoutDashboard,'dashboard'],['/teacher/students',UsersRound,'progress'],['/documents',LibraryBig,'documents'],['/forum',MessagesSquare,'forum']];
const adminLinks=[['/admin',ShieldCheck,'admin'],['/documents',LibraryBig,'documents'],['/forum',MessagesSquare,'forum']];
export default function Shell(){
  const {user,logout,refreshUser,offlineSession}=useAuth();
  const navigate=useNavigate();
  const [open,setOpen]=useState(false);
  const [online,setOnline]=useState(navigator.onLine);
  const [notifications,setNotifications]=useState(0);
  const [syncing,setSyncing]=useState(false);
  const [syncReport,setSyncReport]=useState('');
  const inFlight=useRef(false);
  const [dark,setDark]=useState(()=>localStorage.getItem('ai_doubt_solver_theme')==='dark');
  const lang=user?.preferredLanguage||'en';
  const links=user.role==='teacher'?teacherLinks:user.role==='admin'?adminLinks:studentLinks;
  useEffect(()=>{document.documentElement.setAttribute('data-theme',dark?'dark':'light');localStorage.setItem('ai_doubt_solver_theme',dark?'dark':'light');},[dark]);
  useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[]);
  const getNotifications=useCallback(()=>{if(navigator.onLine&&!offlineSession)api('/notifications?limit=1').then(d=>setNotifications(d.unread)).catch(()=>{});},[offlineSession]);
  useEffect(()=>{getNotifications();const timer=setInterval(getNotifications,60000);return()=>clearInterval(timer);},[getNotifications]);
  useEffect(()=>{if(!online||offlineSession)return;const socket=io({path:'/socket.io',auth:cb=>cb({token:currentToken()}),reconnectionAttempts:3});socket.on('notification',getNotifications);return()=>socket.disconnect();},[getNotifications,online,offlineSession]);
  useEffect(()=>{
    if(!online||offlineSession||user.role!=='student')return;
    let active=true;
    const sync=async()=>{
      if(!active||inFlight.current||!navigator.onLine)return;
      inFlight.current=true;setSyncing(true);
      try {
        const result=await drainPendingQuestions({owner:String(user._id),read:pendingQuestions,
          send:items=>post('/doubts/sync',{items}),remove:removeOfflineQuestion,
          shouldContinue:()=>active&&navigator.onLine,
          onProgress:x=>{if(active)setSyncReport(`${x.sent}/${x.total} uploaded · ${x.remaining} pending`);}});
        if(active&&result.total)setSyncReport(result.remaining?
          `${result.sent}/${result.total} uploaded; ${result.remaining} pending retry`:
          `All ${result.sent} offline questions synchronized`);
      } catch(e) {if(active)setSyncReport(`Sync paused: ${e.message}`);}
      finally {inFlight.current=false;if(active)setSyncing(false);}
    };
    sync();
    const timer=setInterval(sync,30000); // Retry transient network/server errors while online.
    return()=>{active=false;clearInterval(timer);};
  },[online,offlineSession,user._id,user.role]);
  const updateLanguage=async(e)=>{try{await patch('/users/me',{preferredLanguage:e.target.value});await refreshUser();}catch(err){alert(err.message);}};
  const signOut=async()=>{const result=await logout();navigate('/login',{replace:true});if(result.warnings.length)window.alert(result.warnings.join('\n'));};
  return <div className="app-layout">
    {open&&<button className="mobile-scrim" onClick={()=>setOpen(false)} aria-label="Close navigation"/>}
    <aside className={'sidebar '+(open?'sidebar-open':'')}>
      <NavLink className="brand" to={user.role==='admin'?'/admin':user.role==='teacher'?'/teacher':'/dashboard'} onClick={()=>setOpen(false)}><span className="brand-symbol"><BookOpen size={25} strokeWidth={2.3}/></span><span><strong>AI_Doubt_Solver<span className="brand-dot">.</span></strong><small>Learning for everyone</small></span></NavLink>
      <div className="nav-caption">YOUR WORKSPACE</div>
      <nav className="sidebar-nav">{links.map(([to,Icon,label])=><NavLink key={to} end to={to} onClick={()=>setOpen(false)} className={({isActive})=>'nav-item '+(isActive?'active':'')}><Icon size={19}/><span>{t(lang,label)}</span><ChevronRight className="nav-arrow" size={15}/></NavLink>)}</nav>
      <div className="nav-caption nav-caption-late">ACCOUNT</div>
      <nav className="sidebar-nav"><NavLink to="/notifications" className={({isActive})=>'nav-item '+(isActive?'active':'')} onClick={()=>setOpen(false)}><Bell size={19}/>{t(lang,'notifications')}{notifications>0&&<span className="nav-counter">{notifications}</span>}</NavLink><NavLink to="/profile" className={({isActive})=>'nav-item '+(isActive?'active':'')} onClick={()=>setOpen(false)}><UserCircle size={19}/>{t(lang,'profile')}</NavLink></nav>
      <div className="sidebar-bottom"><div className="inspiration"><div className="inspiration-mark"><Sparkles size={19}/></div><strong>A little progress every day.</strong><p>Keep asking, keep growing. Your next breakthrough starts here.</p></div><button className="nav-item sign-out" onClick={signOut}><LogOut size={19}/>{t(lang,'logout')}</button></div>
    </aside>
    <div className="main-column"><header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={()=>setOpen(true)}><Menu size={22}/></button><div className="breadcrumbs">My Workspace <ChevronRight size={14}/><strong>{user.role==='admin'?'Administrator':user.role==='teacher'?'Teacher':'Student'} portal</strong></div></div><div className="topbar-right"><span className={'connection '+(online?'connected':'disconnected')}>{online?<Wifi size={15}/>:<WifiOff size={15}/>}<span>{syncing?'Syncing...':offlineSession?'Offline session':syncReport||t(lang,online?'online':'offline')}</span></span><label className="visually-hidden" htmlFor="site-lang">Language</label><select id="site-lang" className="small-select" value={lang} onChange={updateLanguage} disabled={!online||offlineSession}>{Object.entries(LANGUAGES).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select><button className="icon-button" aria-label="Toggle dark mode" onClick={()=>setDark(v=>!v)}>{dark?<Sun size={19}/>:<Moon size={19}/>}</button><NavLink className="top-avatar" title={user.name} to="/profile">{user.name?.charAt(0).toUpperCase()}</NavLink></div></header>
    <main className="content" id="main-content"><Outlet/></main><footer className="site-footer"><span>© {new Date().getFullYear()} AI_Doubt_Solver • AI-powered learning for rural students</span><span>Learn with curiosity. Grow with confidence.</span></footer></div>
  </div>;
}
