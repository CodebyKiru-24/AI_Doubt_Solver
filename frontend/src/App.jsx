import React from 'react';
import {Navigate,Route,Routes,Link} from 'react-router-dom';
import {AlertTriangle} from 'lucide-react';
import {useAuth} from './context/AuthContext';
import Shell from './components/Shell';
import {Loading,Card} from './components/UI';
import {Login,Register,ForgotPassword,ResetPassword,TeacherAccept,VerifyEmail,GuardianConfirm} from './pages/AuthPages';
import {StudentDashboard,TeacherDashboard,TeacherStudents,AdminOverview} from './pages/Dashboards';
import {AskDoubt,DoubtHistory,DoubtDetail} from './pages/Doubts';
import {DocumentLibrary,DocumentDetail} from './pages/Documents';
import Quizzes from './pages/Quizzes';
import {Forum,ForumDetail} from './pages/Forum';
import Profile from './pages/Profile';
import Notifications from './pages/Notifications';
import {AdminSchools,AdminUsers,AdminReports} from './pages/AdminPages';
class ErrorBoundary extends React.Component{
  constructor(props){super(props);this.state={error:null};}
  static getDerivedStateFromError(error){return {error};}
  componentDidCatch(error,info){console.error('Render error',error,info);}
  render(){return this.state.error?<div className="content"><Card className="panel"><AlertTriangle size={27}/><h2>Something went wrong</h2><p>We couldn't display this page. Try refreshing or navigating back to your dashboard.</p><button className="btn btn-primary" onClick={()=>window.location.reload()}>Reload page</button></Card></div>:this.props.children;}
}
function Home(){const {user}=useAuth();return <Navigate to={user?.role==='admin'?'/admin':user?.role==='teacher'?'/teacher':'/dashboard'} replace/>;}
function Protected({roles,children}){
  const {user,loading}=useAuth();
  if(loading)return <Loading label="Restoring your session..."/>;
  if(!user)return <Navigate to="/login" replace/>;
  if(roles&&!roles.includes(user.role))return <Home/>;
  return children;
}
function Guest({children}){const {user,loading}=useAuth();if(loading)return <Loading/>;return user?<Home/>:children;}
function NotFound(){return <div className="content"><Card className="panel"><h2>Page not found</h2><p>The page you're looking for doesn't exist.</p><Link className="btn btn-primary" to="/">Go home</Link></Card></div>;}
export default function App(){return <ErrorBoundary><Routes>
  <Route path="/login" element={<Guest><Login/></Guest>}/>
  <Route path="/register" element={<Guest><Register/></Guest>}/>
  <Route path="/forgot-password" element={<ForgotPassword/>}/>
  <Route path="/reset-password" element={<ResetPassword/>}/>
  <Route path="/teacher-accept" element={<Guest><TeacherAccept/></Guest>}/>
  <Route path="/verify-email" element={<VerifyEmail/>}/>
  <Route path="/guardian-confirm" element={<GuardianConfirm/>}/>
  <Route element={<Protected><Shell/></Protected>}>
    <Route index element={<Home/>}/>
    <Route path="/dashboard" element={<Protected roles={['student']}><StudentDashboard/></Protected>}/>
    <Route path="/ask" element={<Protected roles={['student']}><AskDoubt/></Protected>}/>
    <Route path="/history" element={<Protected roles={['student']}><DoubtHistory/></Protected>}/>
    <Route path="/doubts/:id" element={<Protected roles={['student']}><DoubtDetail/></Protected>}/>
    <Route path="/documents" element={<DocumentLibrary/>}/>
    <Route path="/documents/:id" element={<DocumentDetail/>}/>
    <Route path="/quizzes" element={<Protected roles={['student']}><Quizzes/></Protected>}/>
    <Route path="/forum" element={<Forum/>}/>
    <Route path="/forum/:id" element={<ForumDetail/>}/>
    <Route path="/teacher" element={<Protected roles={['teacher']}><TeacherDashboard/></Protected>}/>
    <Route path="/teacher/students" element={<Protected roles={['teacher']}><TeacherStudents/></Protected>}/>
    <Route path="/admin" element={<Protected roles={['admin']}><AdminOverview/></Protected>}/>
    <Route path="/admin/schools" element={<Protected roles={['admin']}><AdminSchools/></Protected>}/>
    <Route path="/admin/users" element={<Protected roles={['admin']}><AdminUsers/></Protected>}/>
    <Route path="/admin/reports" element={<Protected roles={['admin']}><AdminReports/></Protected>}/>
    <Route path="/notifications" element={<Notifications/>}/>
    <Route path="/profile" element={<Profile/>}/>
  </Route>
  <Route path="*" element={<NotFound/>}/>
</Routes></ErrorBoundary>}
