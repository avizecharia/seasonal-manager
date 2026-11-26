import { Modal, NoticeHost, useAction } from '@seasonal-manager/client-utils';
import { ReactNode, useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AuthUser, Season } from '@seasonal-manager/shared-types';
import { useAuth } from './Hooks/Auth/Auth.controll';
import { AuthPage } from './Components/Auth/AuthPage';
import { ResetPasswordPage } from './Components/Auth/ResetPasswordPage';
import { ForcedChangePassword } from './Components/Auth/ForcedChangePassword';
import { PersonalArea } from './Components/Auth/PersonalArea';
import { NewUserForm } from './Components/Auth/NewUserForm';
import { MailerAlert } from './Components/Auth/MailerAlert';
import { saveSeason } from './Helpers/Season/Season.helpers';
import { useSeasonSession } from './Hooks/Season/Season.controll';
import { ORDERS_PATH, CUSTOMERS_PATH, HISTORY_PATH, CLOSING_PATH, SUMMARY_PATH, EXPENSES_PATH, SUPPLIERS_PATH, PAYMENTS_PATH, PRODUCTS_PATH, PURCHASES_PATH, INVENTORY_PATH, SEASON_PATH } from './Shared/routes.config';
import { AppRoutes } from './Shared/AppRoutes';
import { AssistantLauncher } from './Components/Assistant/AssistantLauncher';
import { assistantShellEnabled } from './Helpers/Assistant/Assistant.helpers';
import { downloadBackup } from './Helpers/Export/Export.helpers';

const iconProps = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

function IconButton({ label, onClick, children, disabled }: { label: string; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return <button type="button" className="icon-btn" aria-label={label} data-label={label} disabled={disabled} onClick={onClick}>{children}</button>;
}

export function Workspace({ user, onSignOut, onPasswordChanged, onProfileSaved }: { user: AuthUser; onSignOut: () => void; onPasswordChanged: () => void; onProfileSaved: (user: AuthUser) => void }) {
  const { season, choose } = useSeasonSession();
  const [notice, setNotice] = useState('');
  const backup = useAction();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [changingPassword, setChangingPassword] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);
  const [userNotice, setUserNotice] = useState('');
  useEffect(() => { document.querySelector('.tabs a.active')?.scrollIntoView?.({ inline: 'center', block: 'nearest' }); }, [pathname, season]);
  useEffect(() => {
    if (!userNotice) return;
    const timer = setTimeout(() => setUserNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [userNotice]);

  const pick = (s: Season | null) => {
    choose(s);
    setNotice('');
    if (!s) navigate(SEASON_PATH);
  };

  return (
    <>
      <NoticeHost />
      {assistantShellEnabled() && <AssistantLauncher key={user.id} currentSeasonId={season?.id} />}
      <header className="app-header">
        <span>ניהול עסק</span>
        <span className="current-season">
          <span className="user-email">{user.email}</span>
          {season && <span className="season-name">{season.name}</span>}
          {season && (
            <IconButton label="החלף עונה" onClick={() => pick(null)}>
              <svg {...iconProps}><path d="M17 3l4 4-4 4" /><path d="M3 7h18" /><path d="M7 21l-4-4 4-4" /><path d="M21 17H3" /></svg>
            </IconButton>
          )}
          {season && (
            <IconButton label={backup.pending ? 'מוריד גיבוי...' : 'גיבוי'} disabled={backup.pending} onClick={() => { void backup.run(downloadBackup, 'הגיבוי הורד'); }}>
              <svg {...iconProps}><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M4 20h16" /></svg>
            </IconButton>
          )}
          <IconButton label="אזור אישי" onClick={() => setChangingPassword(true)}>
            <svg {...iconProps}><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></svg>
          </IconButton>
          {user.role === 'admin' && (
            <IconButton label="משתמש חדש" onClick={() => setCreatingUser(true)}>
              <svg {...iconProps}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6" /><path d="M22 11h-6" /></svg>
            </IconButton>
          )}
          <IconButton label="התנתק" onClick={onSignOut}>
            <svg {...iconProps}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
          </IconButton>
        </span>
      </header>
      <MailerAlert enabled={user.role === 'admin'} />
      {userNotice && <div className="notice" role="status">{userNotice}</div>}
      {season && (
        <nav className="tabs">
          <NavLink to={INVENTORY_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>מלאי</NavLink>
          <NavLink to={ORDERS_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>הזמנות</NavLink>
          <NavLink to={PURCHASES_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>רכישות</NavLink>
          <NavLink to={PRODUCTS_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>מוצרים</NavLink>
          <NavLink to={CLOSING_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>סגירת עונה</NavLink>
          <NavLink to={SUMMARY_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>סיכום</NavLink>
          <NavLink to={EXPENSES_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>הוצאות</NavLink>
          <NavLink to={SUPPLIERS_PATH} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>ספקים</NavLink>
          <NavLink to={PAYMENTS_PATH} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>תשלומים</NavLink>
          <NavLink to={CUSTOMERS_PATH} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>לקוחות</NavLink>
          <NavLink to={HISTORY_PATH(season.id)} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setNotice('')}>היסטוריה</NavLink>
        </nav>
      )}
      <main className="container">
        <AppRoutes season={season} onChoose={pick} notice={notice} />
      </main>
      {changingPassword && (
        <Modal title="אזור אישי" onClose={() => setChangingPassword(false)}>
          <PersonalArea user={user} onSaved={onProfileSaved} onPasswordChanged={() => { setChangingPassword(false); setUserNotice('הסיסמה שונתה'); onPasswordChanged(); }} />
        </Modal>
      )}
      {creatingUser && (
        <Modal title="משתמש חדש" onClose={() => setCreatingUser(false)}>
          <NewUserForm onCreated={(created) => { setCreatingUser(false); setUserNotice(`המשתמש ${created.email} נוצר. שתף איתו את הסיסמה הזמנית - יתבקש להחליפה בכניסה הראשונה`); }} />
        </Modal>
      )}
    </>
  );
}

export function App() {
  const { user, setUser, signOut } = useAuth();
  const { pathname } = useLocation();
  // The emailed recovery link must open in any browser state - signed out, signed in, or stuck on
  // the forced-change screen - so it wins over every shell. The server revokes all sessions on
  // reset; signing out locally after success keeps the client honest without waiting for a 401.
  if (pathname.startsWith('/reset-password')) {
    return <ResetPasswordPage onDone={() => { saveSeason(null); setUser(null); }} />;
  }
  if (user === undefined) return <div className="status">טוען...</div>;
  if (user === null) {
    return <AuthPage onAuthenticated={(u) => { saveSeason(null); setUser(u); }} />;
  }
  if (user.mustChangePassword) {
    return (
      <>
        <NoticeHost />
        <ForcedChangePassword
          onChanged={() => setUser({ ...user, mustChangePassword: false })}
          onSignOut={() => { saveSeason(null); signOut(); }}
        />
      </>
    );
  }
  return (
    <Workspace
      key={user.id}
      user={user}
      onProfileSaved={setUser}
      onSignOut={() => { saveSeason(null); signOut(); }}
      onPasswordChanged={() => setUser({ ...user, mustChangePassword: false })}
    />
  );
}

export default App;
