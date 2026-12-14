import React,{createContext,useCallback,useContext,useEffect,useState} from 'react';
import {api,post,refreshSession,setAccessToken,onSessionChange,markSignoutPending,clearSignout,signoutStatus,revokePendingSignout} from '../api/client';
import {clearPrivateOffline} from '../offline/store';
const AuthContext=createContext(null);
const OFFLINE_USER='ai_doubt_solver_offline_user';
export function AuthProvider({children}){
  const [user,setUser]=useState(null);
  const [loading,setLoading]=useState(true);
  const [offlineSession,setOfflineSession]=useState(false);
  const change=useCallback(next=>{
    // The signed-out marker takes precedence over stale refresh responses in other tabs.
    if(signoutStatus()&&next)return;
    setUser(next);
    if(next)sessionStorage.setItem(OFFLINE_USER,JSON.stringify(next));
    else sessionStorage.removeItem(OFFLINE_USER);
  },[]);
  useEffect(()=>{
    onSessionChange(change);
    const storage=e=>{
      if(e.key==='ai_doubt_solver_signout_v1'&&e.newValue){setAccessToken(null);change(null);setOfflineSession(false);}
    };
    const retry=()=>{revokePendingSignout().catch(()=>{});};
    window.addEventListener('storage',storage);window.addEventListener('online',retry);
    if(signoutStatus()){
      setAccessToken(null);change(null);setLoading(false);
      retry();
    }else{
      refreshSession().then(d=>{change(d.user);setOfflineSession(false);}).catch(()=>{
        if(!navigator.onLine){
          try{const saved=JSON.parse(sessionStorage.getItem(OFFLINE_USER)||'null');change(saved);setOfflineSession(!!saved);}
          catch{change(null);}
        }else change(null);
      }).finally(()=>setLoading(false));
    }
    return()=>{onSessionChange(null);window.removeEventListener('storage',storage);window.removeEventListener('online',retry);};
  },[change]);
  const authenticate=async(path,data)=>{
    // Revoke the previous offline-logged-out session before creating a new login cookie.
    if(signoutStatus()==='pending')await revokePendingSignout();
    const result=await post(path,data);
    clearSignout();setAccessToken(result.accessToken);change(result.user);setOfflineSession(false);
    return result;
  };
  const logout=async()=>{
    // Block all refresh attempts immediately, even if server is unreachable.
    markSignoutPending();setAccessToken(null);change(null);setOfflineSession(false);
    const warnings=[];
    try{await revokePendingSignout();}
    catch{warnings.push('Server revocation is pending. It will be retried when internet is available.');}
    try{await clearPrivateOffline();}
    catch(e){warnings.push(e.message);}
    return {warnings,pendingServerRevocation:signoutStatus()==='pending'};
  };
  const refreshUser=async()=>{const result=await api('/users/me');change(result);return result;};
  return <AuthContext.Provider value={{user,loading,offlineSession,setUser:change,
    login:data=>authenticate('/auth/login',data),register:data=>authenticate('/auth/register',data),
    acceptTeacher:data=>authenticate('/auth/teacher/accept',data),logout,refreshUser}}>{children}</AuthContext.Provider>;
}
export const useAuth=()=>useContext(AuthContext);
