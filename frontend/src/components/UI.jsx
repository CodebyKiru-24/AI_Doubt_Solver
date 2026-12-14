import React from 'react';
import {AlertCircle,BookOpen,LoaderCircle,ArrowRight,CheckCircle2,Inbox} from 'lucide-react';
export const Card=({children,className='',...rest})=><section className={'card '+className} {...rest}>{children}</section>;
export const Button=({children,variant='primary',className='',loading=false,...props})=><button className={`btn btn-${variant} ${className}`} disabled={loading||props.disabled} {...props}>{loading?<LoaderCircle size={17} className="spin"/>:null}{children}</button>;
export const Field=({label,hint,children})=><label className="field"><span>{label}</span>{children}{hint&&<small>{hint}</small>}</label>;
export const ErrorBox=({error})=>error?<div className="alert error"><AlertCircle size={18}/><span>{String(error)}</span></div>:null;
export const SuccessBox=({message})=>message?<div className="alert success"><CheckCircle2 size={18}/><span>{message}</span></div>:null;
export const Loading=({label='Loading...'})=><div className="loading"><LoaderCircle className="spin"/>{label}</div>;
export const Empty=({title='Nothing here yet',body='New items will appear here when available.'})=><div className="empty"><Inbox size={32}/><strong>{title}</strong><p>{body}</p></div>;
export const Badge=({children,tone='neutral'})=><span className={'badge badge-'+tone}>{children}</span>;
export const PageTitle=({eyebrow,title,description,action})=><div className="page-header"><div>{eyebrow&&<div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description&&<p>{description}</p>}</div>{action}</div>;
export const Metric=({icon:Icon,value,label,tone='indigo',sub})=><div className="metric"><span className={'metric-icon '+tone}>{Icon&&<Icon size={21}/>}</span><strong>{value??'—'}</strong><span>{label}</span>{sub&&<small>{sub}</small>}</div>;
export function useAsyncEffect(callback,deps){React.useEffect(()=>{let active=true;callback(()=>active);return()=>{active=false;};},deps);}
