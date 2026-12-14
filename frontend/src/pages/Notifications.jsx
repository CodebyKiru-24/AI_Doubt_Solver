import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {Bell,CheckCheck,ArrowUpRight} from 'lucide-react';
import {api,patch} from '../api/client';
import {Card,PageTitle,Button,Empty,Loading,ErrorBox} from '../components/UI';
export default function Notifications(){
  const [items,setItems]=useState(null),[error,setError]=useState(''),[unread,setUnread]=useState(0);
  const load=()=>api('/notifications?limit=50').then(d=>{setItems(d.items);setUnread(d.unread);}).catch(e=>setError(e.message));
  useEffect(()=>{load();},[]);
  const all=async()=>{try{await patch('/notifications/read-all',{});load();}catch(e){setError(e.message);}};
  const read=async n=>{try{await patch(`/notifications/${n._id}/read`,{});load();}catch(e){setError(e.message);}};
  return <><PageTitle eyebrow="YOUR UPDATES" title="Notifications" description={`${unread} unread updates`} action={<Button variant="soft" onClick={all}><CheckCheck size={17}/> Mark all read</Button>}/><ErrorBox error={error}/><Card className="panel">{!items?<Loading/>:!items.length?<Empty title="You're all caught up" body="When teachers reply or your AI answers finish, updates will appear here."/>:<div className="list-rows">{items.map(n=><div key={n._id} className={'list-row notification-row '+(!n.read?'unread':'')}><span className="list-icon"><Bell size={18}/></span><span className="list-copy"><strong>{n.title}</strong><small>{n.body}</small><small>{new Date(n.createdAt).toLocaleString()}</small></span>{n.link?<Link to={n.link} onClick={()=>read(n)} className="text-link">Open <ArrowUpRight size={14}/></Link>:!n.read?<button className="btn btn-soft" onClick={()=>read(n)}>Read</button>:null}</div>)}</div>}</Card></>;
}
