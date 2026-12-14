const BASE=(import.meta.env.VITE_API_URL||'/api/v1').replace(/\/$/,'');
const SIGNOUT='ai_doubt_solver_signout_v1';
let accessToken=null;
let refreshPromise=null;
let listener=null;
export class ApiError extends Error{
  constructor(message,status=0,code='NETWORK_UNAVAILABLE'){
    super(message);this.name='ApiError';this.status=status;this.code=code;
  }
}
export const isNetworkFailure=e=>e?.code==='NETWORK_UNAVAILABLE';
export const signoutStatus=()=>localStorage.getItem(SIGNOUT);
export const markSignoutPending=()=>{localStorage.setItem(SIGNOUT,'pending');accessToken=null;};
export const clearSignout=()=>localStorage.removeItem(SIGNOUT);
export const setAccessToken=value=>{accessToken=value;};
export const currentToken=()=>accessToken;
export const onSessionChange=fn=>{listener=fn;};
export async function revokePendingSignout(){
  if(signoutStatus()!=='pending')return true;
  let response;
  try{response=await fetch(BASE+'/auth/logout',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:'{}'});}
  catch{throw new ApiError('Server session could not be revoked yet. Sign-out is pending until the connection returns.');}
  if(!response.ok)throw new ApiError('Server sign-out could not be confirmed.',response.status,'LOGOUT_PENDING');
  localStorage.setItem(SIGNOUT,'done');return true;
}
export async function refreshSession(){
  if(signoutStatus())throw new ApiError('You signed out on this device. Sign in explicitly to start a new session.',401,'SIGNED_OUT');
  if(refreshPromise)return refreshPromise;
  refreshPromise=(async()=>{
    let response;
    try{response=await fetch(BASE+'/auth/refresh',{method:'POST',credentials:'include'});}
    catch{throw new ApiError('Unable to reach the server. Check your connection.');}
    if(!response.ok){setAccessToken(null);throw new ApiError('Session unavailable',response.status,'UNAUTHENTICATED');}
    const json=await response.json();setAccessToken(json.data.accessToken);
    if(!signoutStatus())listener?.(json.data.user);
    return json.data;
  })().finally(()=>{refreshPromise=null;});
  return refreshPromise;
}
export async function api(path,{method='GET',body,raw=false,blob=false,skipRefresh=false,signal}={}){
  const doFetch=async()=>{
    try{return await fetch(BASE+path,{method,headers:{...(accessToken?{Authorization:`Bearer ${accessToken}`}:{ }),
      ...(body instanceof FormData?{}:{'Content-Type':'application/json'})},
      body:body===undefined?undefined:body instanceof FormData?body:JSON.stringify(body),
      credentials:'include',signal});}
    catch(e){throw new ApiError(e.name==='AbortError'?'Request was interrupted.':'Could not reach the server. Check your connection and try again.');}
  };
  let response=await doFetch();
  if(response.status===401&&!skipRefresh&&!path.startsWith('/auth/')){
    try{await refreshSession();response=await doFetch();}
    catch(e){if(!isNetworkFailure(e))listener?.(null);throw e;}
  }
  if(!response.ok){
    let message=`Request failed (${response.status})`,code='HTTP_ERROR';
    try{const json=await response.json();message=json.message||message;code=json.code||code;}catch{}
    throw new ApiError(message,response.status,code);
  }
  if(blob)return response.blob();
  if(raw)return response;
  const json=await response.json();return json.data;
}
export const post=(path,body)=>api(path,{method:'POST',body});
export const patch=(path,body)=>api(path,{method:'PATCH',body});
export const del=path=>api(path,{method:'DELETE'});
