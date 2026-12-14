import React,{useEffect,useState} from 'react';
import {Link,useParams,useNavigate,useSearchParams} from 'react-router-dom';
import {LibraryBig,Search,FileText,UploadCloud,ArrowRight,BookOpen,Filter,Download,Bookmark,FileQuestion,MessageCircleQuestion,FileUp,Sparkles,ExternalLink,FileDown,Copy,Check,Info} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import {api,post,patch,del} from '../api/client';
import {useAuth} from '../context/AuthContext';
import {cacheDocument,cachedDocument,cachedDocumentMetadata,listCachedDocumentMetadata,removeCachedDocument} from '../offline/store';
import {Card,Button,PageTitle,ErrorBox,SuccessBox,Loading,Empty,Badge,Field} from '../components/UI';
import {SUBJECTS,LANGUAGES} from '../i18n';
const DOC_TYPES={pdf:'PDF document',docx:'Word document',pptx:'Presentation',txt:'Text notes'};
function resourceIcon(doc){const ext=doc.originalName?.split('.').pop()?.toLowerCase();return <span className={'doc-type doc-'+(ext||'generic')}><FileText size={25}/><small>{ext?.toUpperCase()||'FILE'}</small></span>;}
export function DocumentLibrary(){
  const {user}=useAuth();const canUpload=['teacher','admin'].includes(user.role);
  const [data,setData]=useState(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[subject,setSubject]=useState(''),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[showUpload,setShowUpload]=useState(false),[busy,setBusy]=useState(false);
  const [file,setFile]=useState(null),[form,setForm]=useState({title:'',description:'',subject:'Mathematics',grade:'',unit:'',chapter:'',board:'Tamil Nadu State Board',language:'en',visibility:user.role==='admin'?'public':'school'});
  const load=()=>api('/documents?limit=50'+(subject?'&subject='+encodeURIComponent(subject):'')+(query?'&search='+encodeURIComponent(query):'')).then(x=>{setData(x);setError('');}).catch(async e=>{
    try {const items=(await listCachedDocumentMetadata(String(user._id)))
      .filter(x=>(!subject||x.subject===subject)&&(!query||x.title.toLowerCase().includes(query.toLowerCase())));
      setData({items,total:items.length});setMessage('Offline library: showing documents encrypted and saved on this device.');
    }catch(inner){setError(e.message+' / '+inner.message);setData({items:[],total:0});}
  });
  useEffect(()=>{load();},[subject,query]);
  const upload=async e=>{e.preventDefault();setError('');setMessage('');if(!file)return setError('Please select a document');setBusy(true);try{const body=new FormData();Object.entries(form).forEach(([k,v])=>body.append(k,v));body.append('file',file);const result=await post('/documents/upload',body);setMessage('Document uploaded. Indexing has started; refresh to see its latest status.');setShowUpload(false);setFile(null);await load();}catch(e){setError(e.message);}finally{setBusy(false);}};
  return <><PageTitle eyebrow="LEARNING RESOURCES" title="Study library" description="Explore learning resources shared by verified teachers and administrators." action={canUpload?<Button onClick={()=>setShowUpload(s=>!s)}><UploadCloud size={17}/>{showUpload?'Close upload':'Upload material'}</Button>:null}/><ErrorBox error={error}/><SuccessBox message={message}/>
    {showUpload&&<Card className="panel upload-panel"><div className="panel-heading"><div><div className="eyebrow">RESOURCE MANAGEMENT</div><h3>Share study material</h3></div></div><form className="upload-grid" onSubmit={upload}><Field label="Document (PDF, DOCX, PPTX or TXT, up to 15 MB)"><input type="file" accept=".pdf,.docx,.pptx,.txt" required onChange={e=>{const f=e.target.files?.[0];setFile(f);if(f&&!form.title)setForm(a=>({...a,title:f.name.replace(/\.[^.]+$/,'')}));}}/></Field><Field label="Title"><input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></Field><Field label="Subject"><select value={form.subject} onChange={e=>setForm({...form,subject:e.target.value})}>{SUBJECTS.map(s=><option key={s}>{s}</option>)}</select></Field><Field label="Grade"><select value={form.grade} onChange={e=>setForm({...form,grade:e.target.value})}><option value="">All grades</option>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}</select></Field><Field label="Unit"><input value={form.unit} onChange={e=>setForm({...form,unit:e.target.value})} placeholder="Unit 1"/></Field><Field label="Chapter"><input value={form.chapter} onChange={e=>setForm({...form,chapter:e.target.value})} placeholder="Introduction"/></Field><Field label="Language"><select value={form.language} onChange={e=>setForm({...form,language:e.target.value})}>{Object.entries(LANGUAGES).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></Field><Field label="Visibility"><select value={form.visibility} onChange={e=>setForm({...form,visibility:e.target.value})}><option value="private">Only me</option><option value="school">My school</option>{user.role==='admin'&&<option value="public">All learners</option>}</select></Field><Field label="Description"><textarea rows={2} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></Field><div className="upload-submit"><Button loading={busy} type="submit"><FileUp size={17}/> Upload & index</Button></div></form><p className="muted body-small">Uploaded materials enter a real extraction and indexing queue. Large or scanned documents may take longer. Failed documents show their actual status.</p></Card>}
    <Card className="filter-card"><div className="search-field"><Search size={19}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Find notes, textbooks, topics..." onKeyDown={e=>e.key==='Enter'&&setQuery(search)}/><button className="mini-link" onClick={()=>setQuery(search)}>Search</button></div><div className="filter-select"><Filter size={17}/><select value={subject} onChange={e=>setSubject(e.target.value)}><option value="">All subjects</option>{SUBJECTS.map(s=><option key={s}>{s}</option>)}</select></div></Card>
    {!data?<Loading/>:<><div className="section-heading"><h3>Available materials</h3><Badge>{data.total} resources</Badge></div>{data.items?.length?<div className="document-grid">{data.items.map(doc=><Link to={`/documents/${doc._id}`} className="document-card" key={doc._id}>{resourceIcon(doc)}<div className="document-content"><Badge tone={doc.status==='ready'?'success':doc.status==='failed'?'danger':'warning'}>{doc.status}</Badge><h3>{doc.title}</h3><p>{doc.description||`${doc.subject} study resource`}</p><div className="doc-meta"><span>{doc.subject}</span>{doc.grade&&<span>Grade {doc.grade}</span>}{doc.chapter&&<span>{doc.chapter}</span>}</div></div><div className="doc-bottom"><small>Shared by {doc.uploader?.name||'Teacher'}</small><ArrowRight size={17}/></div></Link>)}</div>:<Empty title="No documents found" body="Try another subject or search term, or ask your teacher to share resources."/>}</>}
  </>;
}
export function DocumentDetail(){
  const {id}=useParams();const [params]=useSearchParams();const {user}=useAuth();const navigate=useNavigate();
  const [doc,setDoc]=useState(null),[preview,setPreview]=useState(''),[chunks,setChunks]=useState([]),[error,setError]=useState(''),[message,setMessage]=useState(''),[question,setQuestion]=useState(''),[busy,setBusy]=useState(false),[study,setStudy]=useState(null),[studyBusy,setStudyBusy]=useState('');
  const owner=String(user._id);
  const load=async()=>{
    try{const record=await api('/documents/'+id);setDoc(record);setError('');}
    catch(e){
      try{const offline=await cachedDocumentMetadata(id,owner);
        if(offline){setDoc(offline);setError('');setMessage('Offline copy unlocked. AI questions and study tools need internet.');}
        else {setError(e.message);setDoc(null);}
      }catch(inner){setError(inner.message);setDoc(null);}
    }
  };
  useEffect(()=>{load();const t=setInterval(()=>{if(navigator.onLine)load();},10000);return()=>clearInterval(t);},[id,owner]);
  useEffect(()=>{let revoked=null;let live=true;if(!doc||doc.status!=='ready')return;
    api(`/documents/${id}/citations?limit=20`).then(d=>{if(live)setChunks(d.items);}).catch(()=>{});
    (async()=>{try{let b;if(navigator.onLine)b=await api(`/documents/${id}/file?preview=1`,{blob:true});else b=await cachedDocument(id,owner);if(b&&live&&doc.mimeType==='application/pdf'){revoked=URL.createObjectURL(b);setPreview(revoked);}else if(!b&&!navigator.onLine)setError('Document was not saved for offline use.');}catch(e){try{const cached=await cachedDocument(id,owner);if(cached&&live&&doc.mimeType==='application/pdf'){revoked=URL.createObjectURL(cached);setPreview(revoked);}}catch(inner){if(live)setError(inner.message);}}})();
    return()=>{live=false;if(revoked)URL.revokeObjectURL(revoked);};
  },[id,doc?.status,doc?.mimeType]);
  const fetchFile=async()=>{try{return navigator.onLine?await api(`/documents/${id}/file`,{blob:true}):await cachedDocument(id,owner);}catch(e){const cached=await cachedDocument(id,owner);if(cached)return cached;throw e;}};
  const download=async()=>{setError('');try{const blob=await fetchFile();if(!blob)throw Error('File not available offline');const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=doc.originalName||'learning-resource';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setError(e.message);}};
  const saveOffline=async()=>{setError('');try{const blob=await fetchFile();if(!blob)throw Error('File unavailable');await cacheDocument(id,blob,doc,owner);setMessage('Document encrypted and saved offline. Keep your passphrase safe; signing out clears private saved files.');}catch(e){setError(e.message);}};
  const removeOffline=async()=>{try{await removeCachedDocument(id,owner);setMessage('Offline copy removed from this device.');}catch(e){setError(e.message);}};
  const ask=async e=>{e.preventDefault();if(!navigator.onLine)return setError('You must reconnect to ask the AI about this document.');setError('');setBusy(true);try{const d=await post('/doubts',{question,subject:doc.subject,grade:doc.grade||user.grade||9,language:user.preferredLanguage,documentId:doc._id,idempotencyKey:crypto.randomUUID()});navigate('/doubts/'+d.id);}catch(e){setError(e.message);}finally{setBusy(false);}};
  const generate=async action=>{
    if(!navigator.onLine)return setError('Reconnect to generate AI study materials.');
    setError('');setStudy(null);setStudyBusy(action);
    try {setStudy({...await post(`/documents/${id}/study`,{action}),action});}
    catch(e){setError(e.message);setStudyBusy('');}
  };
  useEffect(()=>{
    if(!study?.id||!['queued','processing'].includes(study.status))return;
    let active=true;
    const poll=()=>api(`/documents/${id}/study/${study.id}`).then(value=>{
      if(!active)return;
      setStudy({...value,id:study.id,action:study.action});
      if(value.status==='ready'||value.status==='failed'){
        setStudyBusy('');
        if(value.status==='failed')setError(value.errorCode||'Study generation failed. Please retry.');
      }
    }).catch(e=>{if(active){setStudyBusy('');setError('Unable to check study status: '+e.message);}});
    poll();const timer=setInterval(poll,5000);
    return()=>{active=false;clearInterval(timer);};
  },[study?.id,study?.status,id]);
  const archive=async()=>{if(!confirm('Archive this document? Students will no longer see it.'))return;try{await del('/documents/'+id);navigate('/documents');}catch(e){setError(e.message);}};
  return <><PageTitle eyebrow="STUDY LIBRARY / DOCUMENT" title={doc?.title||'Study material'} description={doc?.description||'Explore this learning resource and ask document-grounded questions.'} action={<Link to="/documents" className="btn btn-soft">Back to library</Link>}/><ErrorBox error={error}/><SuccessBox message={message}/>{!doc?(error?<Empty title="Resource unavailable" body="This document has not been saved for offline use, or you need to unlock it with the original passphrase."/>:<Loading/>):<><div className="document-detail-info"><Badge tone={doc.status==='ready'?'success':doc.status==='failed'?'danger':'warning'}>{doc.status}</Badge><Badge>{doc.subject}</Badge>{doc.grade&&<Badge>Grade {doc.grade}</Badge>}<span>{doc.originalName} • {(doc.bytes/1024/1024).toFixed(2)} MB</span>{doc.status==='ready'&&<span>{doc.pageCount} sections/pages indexed</span>}</div>{doc.indexingWarning&&<div className="alert error"><Info size={17}/>{doc.indexingWarning}</div>}<div className="button-bar"><Button variant="soft" onClick={download}><Download size={17}/> Download</Button><Button variant="soft" onClick={saveOffline}><Bookmark size={17}/> Save offline</Button><Button variant="outline" onClick={removeOffline}>Remove offline copy</Button>{(user.role==='admin'||String(doc.uploader)===String(user._id))&&<Button variant="danger" onClick={archive}>Archive document</Button>}</div>
    {doc.status==='failed'&&<Card className="panel"><ErrorBox error={`Document indexing failed: ${doc.errorCode||'Unable to extract content'}`}/><p>Try a text-based PDF or contact your school administrator.</p></Card>}
    {doc.status==='ready'&&<div className="document-detail-layout"><div className="column-stack"><Card className="panel viewer-panel"><div className="panel-heading"><div><span className="eyebrow">SOURCE MATERIAL</span><h3>Document preview</h3></div><FileText className="muted" size={20}/></div>{preview?<iframe title="PDF study document" className="pdf-iframe" src={preview+'#page='+Math.max(1,Number(params.get('page')||1))+'&toolbar=1'}/>:doc.mimeType==='application/pdf'?<Loading label="Loading PDF preview..."/>:chunks.length?<div className="text-preview">{chunks.map(x=><section key={x._id}><strong>{x.section|| (x.page?`Page ${x.page}`:'Document excerpt')}</strong><p>{x.text}</p></section>)}</div>:<Empty title="Preview unavailable" body="Download the original file to view it in your preferred application."/>}</Card></div>
    <div className="column-stack"><Card className="panel"><div className="panel-heading"><div><span className="eyebrow">LEARN WITH AI</span><h3>Ask this document</h3></div><Sparkles size={21} className="accent"/></div><p className="body-small muted">AI_Doubt_Solver will search this material and cite the supporting pages or slides. If the answer is not found, it will say so.</p>{user.role==='student'?<form onSubmit={ask} className="form-stack"><Field label="Your question"><textarea rows={4} required minLength={2} maxLength={5000} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="What is the main idea of chapter 2?"/></Field><Button type="submit" loading={busy}><MessageCircleQuestion size={17}/> Ask from this document</Button></form>:<p className="muted body-small">Document Q&amp;A is available to students.</p>}</Card><Card className="panel"><div className="panel-heading"><h3>Study tools</h3></div><p className="body-small muted">Create study aids grounded in the extracted document content.</p><div className="study-tools">{[['summary','Summarize'],['definitions','Key definitions'],['questions','Important questions'],['flashcards','Flashcards']].map(([key,label])=><button key={key} className="study-tool" disabled={!!studyBusy} onClick={()=>generate(key)}><Sparkles size={17}/>{label}</button>)}</div>{studyBusy&&<Loading label={`Generating ${studyBusy}...`}/>}</Card>{study?.status==='ready'&&<Card className="panel"><div className="panel-heading"><h3>AI study guide</h3><Button variant="outline" onClick={()=>navigator.clipboard.writeText(study.text)}> <Copy size={15}/> Copy</Button></div><div className="markdown"><ReactMarkdown>{study.text}</ReactMarkdown></div><p className="muted body-small">Generated with hierarchical processing across {study.coverage?.processedChunks||'?'} of {study.coverage?.totalChunks||'?'} indexed chunks. Verify important details against the source material; AI summaries can omit or misinterpret information.</p></Card>}</div></div>}
    {doc.status==='queued'||doc.status==='processing'?<Card className="panel"><Loading label="Document is being processed. This page refreshes the status automatically."/></Card>:null}
  </>}</>;
}
