import React, { useState, useEffect } from 'react';
import { 
  User, 
  Lock, 
  Mail, 
  UserPlus, 
  LogIn, 
  LogOut, 
  X, 
  CheckCircle2, 
  AlertCircle, 
  Cloud, 
  ShieldCheck,
  Eye,
  EyeOff,
  Send,
  Compass
} from 'lucide-react';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  updateProfile,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  User as FirebaseUser
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useLanguage } from '../contexts/LanguageContext';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  currentUser: FirebaseUser | null;
  initialTab?: 'login' | 'register';
  onContinueAsGuest?: () => void;
  featureNotice?: string;
}

export const AuthModal: React.FC<Props> = ({
  isOpen,
  onClose,
  currentUser,
  initialTab,
  onContinueAsGuest,
  featureNotice
}) => {
  const { tx } = useLanguage();
  const [activeTab, setActiveTab] = useState<'login' | 'register' | 'forgot'>(initialTab || (currentUser ? 'login' : 'login'));
  const [emailOrUsername, setEmailOrUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (initialTab) {
        setActiveTab(initialTab);
      }
      setError('');
      setSuccess('');
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  // Helper to format email if user enters plain username like "yoan" or Cyrillic "йоан"
  // ALWAYS lowercase, transliterate Cyrillic, strip spaces, and trim to prevent mobile keyboard auto-capitalization bugs
  const formatEmail = (input: string) => {
    let trimmed = input.trim().toLowerCase();
    if (!trimmed) return '';
    if (trimmed.includes('@')) {
      return trimmed.replace(/\s+/g, '');
    }

    // Transliterate Cyrillic characters to Latin if entered in Bulgarian letters (e.g. йоан -> yoan, иван -> ivan)
    const cyrillicMap: Record<string, string> = {
      'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ж': 'zh', 'з': 'z',
      'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p',
      'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'h', 'ц': 'ts', 'ч': 'ch',
      'ш': 'sh', 'щ': 'sht', 'ъ': 'u', 'ь': 'y', 'ю': 'yu', 'я': 'ya'
    };
    trimmed = trimmed.split('').map(char => cyrillicMap[char] || char).join('');
    // Remove all spaces and invalid symbols
    trimmed = trimmed.replace(/[^a-z0-9._-]/g, '');
    if (!trimmed) return '';
    return `${trimmed}@stocktracker.app`;
  };

  const isRealEmail = (input: string) => {
    const formatted = formatEmail(input);
    return formatted.includes('@') && !formatted.endsWith('@stocktracker.app');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const formattedEmail = formatEmail(emailOrUsername);
    if (!formattedEmail || !password) {
      setError(tx('Моля попълнете имейл/потребителско име и парола!', 'Please enter your email/username and password.'));
      return;
    }

    try {
      setLoading(true);
      await signInWithEmailAndPassword(auth, formattedEmail, password);
      setSuccess(tx('Успешен вход! Данните се синхронизират...', 'Signed in! Syncing your data...'));
      onClose();
    } catch (err: any) {
      console.error("Login error:", err);
      if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        setError(tx('Грешно потребителско име/имейл или парола! Проверете главни/малки букви или кликнете на "Нова Регистрация" горе.', 'Invalid username/email or password. Check capitalization or click "Create Account" above.'));
      } else if (err.code === 'auth/invalid-email') {
        setError(tx('Невалиден формат на имейл или потребителско име!', 'Invalid email or username format.'));
      } else if (err.code === 'auth/too-many-requests') {
        setError(tx('Твърде много неуспешни опити! Достъпът е временно ограничен от съображения за сигурност. Моля изчакайте малко или използвайте "Забравена парола".', 'Too many failed attempts. Please wait a moment or use "Forgot password".'));
      } else if (err.code === 'auth/network-request-failed') {
        setError(tx('Проблем с мрежата или интернет връзката на устройството. Моля опитайте отново или влезте като Гост.', 'Network error. Please try again or continue as Guest.'));
      } else if (err.code === 'auth/user-disabled') {
        setError(tx('Този профил е временно деактивиран.', 'This account has been temporarily disabled.'));
      } else if (err.code === 'auth/configuration-not-found') {
        setError(tx('Моля активирайте "Email/Password" във Firebase Console или използвайте Гост достъп.', 'Please enable "Email/Password" in Firebase Console or continue as Guest.'));
      } else {
        setError(err.message || tx('Грешка при вход. Опитайте отново!', 'Sign-in error. Please try again.'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const formattedEmail = formatEmail(emailOrUsername);
    if (!formattedEmail || !password) {
      setError(tx('Моля попълнете всички задължителни полета!', 'Please fill in all required fields.'));
      return;
    }

    if (password.length < 6) {
      setError(tx('Паролата трябва да е поне 6 символа!', 'Password must be at least 6 characters.'));
      return;
    }

    if (password !== confirmPassword) {
      setError(tx('Паролите не съвпадат!', 'Passwords do not match.'));
      return;
    }

    try {
      setLoading(true);
      const userCred = await createUserWithEmailAndPassword(auth, formattedEmail, password);
      
      if (displayName.trim()) {
        await updateProfile(userCred.user, { displayName: displayName.trim() });
      }

      // Send verification email if it's a real email address
      if (isRealEmail(emailOrUsername)) {
        try {
          await sendEmailVerification(userCred.user);
          setSuccess(tx('Акаунтът е създаден! Изпратихме имейл за потвърждение.', 'Account created! Verification email sent.'));
        } catch (emailErr) {
          console.warn("Could not send email verification:", emailErr);
          setSuccess(tx('Акаунтът е създаден успешно!', 'Account created successfully!'));
        }
      } else {
        setSuccess(tx('Акаунтът е създаден успешно! Влязохте в профила си.', 'Account created! You are now signed in.'));
      }

      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err: any) {
      console.error("Register error:", err);
      if (err.code === 'auth/email-already-in-use') {
        setError(tx('Този имейл/потребителско име вече е регистриран! Моля преминете на таб "Вход с Имейл".', 'This email/username is already registered. Please switch to the "Sign In" tab.'));
      } else if (err.code === 'auth/weak-password') {
        setError(tx('Паролата е прекалено слаба (поне 6 символа).', 'Password is too weak (at least 6 characters).'));
      } else if (err.code === 'auth/network-request-failed') {
        setError(tx('Проблем с интернет връзката на устройството. Опитайте отново.', 'Network connection error. Please try again.'));
      } else if (err.code === 'auth/configuration-not-found') {
        setError(tx('Моля активирайте "Email/Password" във Firebase Console (Authentication -> Sign-in method -> Enable).', 'Please enable "Email/Password" in Firebase Console.'));
      } else {
        setError(err.message || tx('Грешка при регистрация.', 'Registration error.'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const formattedEmail = formatEmail(emailOrUsername);
    if (!formattedEmail) {
      setError(tx('Моля въведете Вашия имейл!', 'Please enter your email address.'));
      return;
    }

    if (formattedEmail.endsWith('@stocktracker.app')) {
      setError(tx('За акаунти, регистрирани само с потребителско име, възстановяването по имейл не е налично. Въведете Вашия реален имейл или регистрирайте нов акаунт.', 'Email password reset is not available for username-only accounts. Enter your real email or create a new account.'));
      return;
    }

    try {
      setLoading(true);
      await sendPasswordResetEmail(auth, formattedEmail);
      setSuccess(tx('Изпратихме ви имейл с инструкции за възстановяване на паролата! Проверете входящата поща и спам папката.', 'Password reset instructions sent! Check your inbox and spam folder.'));
    } catch (err: any) {
      console.error("Password reset error:", err);
      if (err.code === 'auth/user-not-found') {
        setError(tx('Не открихме акаунт с този имейл адрес.', 'No account found with this email address.'));
      } else if (err.code === 'auth/invalid-email') {
        setError(tx('Невалиден формат на имейл адреса.', 'Invalid email address format.'));
      } else if (err.code === 'auth/network-request-failed') {
        setError(tx('Проблем с интернет връзката. Опитайте отново.', 'Network error. Please try again.'));
      } else {
        setError(tx('Грешка при изпращане на имейла. Моля опитайте отново.', 'Error sending reset email. Please try again.'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerificationEmail = async () => {
    if (!currentUser) return;
    try {
      setLoading(true);
      setError('');
      await sendEmailVerification(currentUser);
      setSuccess(tx('Потвърдителният имейл е изпратен отново! Проверете пощата си.', 'Verification email resent! Check your inbox.'));
    } catch (err: any) {
      console.error("Resend verification error:", err);
      setError(tx('Грешка при изпращане на писмото.', 'Error sending verification email.'));
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      setLoading(true);
      // Clear local cached portfolio keys on logout so switching accounts on the same browser never leaks private data
      try {
        localStorage.removeItem('user_portfolio_positions');
        localStorage.removeItem('user_portfolio_transactions');
        localStorage.removeItem('user_portfolio_dividends');
        localStorage.removeItem('user_portfolio_cash');
        localStorage.removeItem('user_portfolio_stocks');
        localStorage.removeItem('user_portfolio_alerts');
        localStorage.removeItem('user_portfolio_deleted_tickers');
        localStorage.removeItem('user_portfolio_base_currency');
      } catch {}
      await signOut(auth);
      setSuccess(tx('Излязохте от акаунта си.', 'Signed out successfully.'));
      setTimeout(() => {
        onClose();
      }, 800);
    } catch (err: any) {
      setError(tx('Грешка при изход.', 'Sign-out error.'));
    } finally {
      setLoading(false);
    }
  };


  return (
    <div 
      className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fadeIn overflow-y-auto"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-bg border border-border rounded-3xl w-full max-w-md p-4 sm:p-6 shadow-2xl relative flex flex-col my-auto max-h-[92vh] overflow-y-auto scroll-smooth">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/40 pb-3 sm:pb-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-ink tracking-tight">
                {currentUser ? tx('Моят Акаунт & Синхронизация', 'My Account & Cloud Sync') : tx('Вход / Регистрация в Профила', 'Sign In / Create Account')}
              </h2>
              <p className="text-[11px] font-semibold text-ink-muted leading-tight">
                {tx('Защитено портфолио и синхронизация на всички устройства', 'Private portfolio and cloud sync across all devices')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-ink-muted hover:text-ink hover:bg-card transition-colors cursor-pointer shrink-0"
            title={tx('Затвори', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Logged in state display */}
        {currentUser ? (
          <div className="py-4 sm:py-6 space-y-4">
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-black text-emerald-300 uppercase tracking-wider">
                  {tx('Акаунтът е влязъл успешно!', 'Signed in successfully')}
                </h3>
                <p className="text-sm font-extrabold text-ink mt-1">
                  {currentUser.displayName || currentUser.email}
                </p>
                <p className="text-[11px] text-emerald-400/90 font-medium mt-0.5">
                  🟢 {tx('Автоматичната синхронизация работи в реално време на всички ваши устройства.', 'Automatic real-time cloud sync is active across all your devices.')}
                </p>
                {currentUser.email && !currentUser.email.endsWith('@stocktracker.app') && (
                  <div className="mt-2.5 pt-2 border-t border-emerald-500/20 text-[11px]">
                    {currentUser.emailVerified ? (
                      <span className="text-emerald-300 font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        {tx('Имейлът е потвърден', 'Email verified')}
                      </span>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <span className="text-amber-300 font-medium">{tx('Очаква потвърждение', 'Pending verification')}</span>
                        <button
                          type="button"
                          onClick={handleResendVerificationEmail}
                          disabled={loading}
                          className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 rounded-lg font-bold border border-amber-500/30 transition-all text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          {tx('Изпрати имейл отново', 'Resend verification email')}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {error && (
              <div className="bg-rose-500/15 border border-rose-500/30 text-rose-300 p-3 rounded-xl text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {success && (
              <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 p-3 rounded-xl text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{success}</span>
              </div>
            )}

            <div className="pt-2 flex flex-col gap-2">
              <button
                onClick={handleLogout}
                disabled={loading}
                className="w-full py-3 px-4 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 font-extrabold text-xs rounded-xl border border-rose-500/40 transition-all flex items-center justify-center gap-2 cursor-pointer uppercase"
              >
                <LogOut className="w-4 h-4" />
                {loading ? tx('Излизане...', 'Signing out...') : tx('Изход от Акаунта', 'Sign Out')}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Feature Notice for Gated Actions */}
            {featureNotice && (
              <div className="mt-3 bg-amber-500/10 border border-amber-500/30 text-amber-300 p-3 rounded-2xl text-xs font-bold flex items-center gap-2.5 shadow-xs">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{featureNotice}</span>
              </div>
            )}

            {/* Primary Login / Register Tabs */}
            <div className="flex border-b border-border/40 my-3.5 text-xs font-black shrink-0">
              <button
                type="button"
                onClick={() => { setActiveTab('login'); setError(''); setSuccess(''); }}
                className={`flex-1 py-2.5 text-center border-b-2 transition-all flex items-center justify-center gap-1.5 cursor-pointer uppercase ${
                  activeTab === 'login' || activeTab === 'forgot'
                    ? 'border-indigo-500 text-indigo-400 bg-indigo-500/10 rounded-t-xl font-black'
                    : 'border-transparent text-ink-muted hover:text-ink font-bold'
                }`}
              >
                <LogIn className="w-4 h-4" />
                <span>{tx('Вход с Имейл', 'Sign In')}</span>
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('register'); setError(''); setSuccess(''); }}
                className={`flex-1 py-2.5 text-center border-b-2 transition-all flex items-center justify-center gap-1.5 cursor-pointer uppercase ${
                  activeTab === 'register'
                    ? 'border-indigo-500 text-indigo-400 bg-indigo-500/10 rounded-t-xl font-black'
                    : 'border-transparent text-ink-muted hover:text-ink font-bold'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                <span>{tx('Нова Регистрация', 'Create Account')}</span>
              </button>
            </div>

            {/* Error / Success Messages */}
            {error && (
              <div className="mb-3 bg-rose-500/15 border border-rose-500/30 text-rose-300 p-3 rounded-xl text-xs font-semibold flex items-center gap-2 animate-shake">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {success && (
              <div className="mb-3 bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 p-3 rounded-xl text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{success}</span>
              </div>
            )}

            {/* LOGIN FORM */}
            {activeTab === 'login' && (
              <form onSubmit={handleLogin} className="space-y-3.5 py-1">
                <div>
                  <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-1">
                    {tx('Имейл или Потребителско име', 'Email or Username')}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3 top-3 text-ink-muted" />
                    <input
                      type="text"
                      placeholder={tx('напр. yoan@gmail.com или yoan', 'e.g. name@email.com or username')}
                      value={emailOrUsername}
                      onChange={(e) => setEmailOrUsername(e.target.value)}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoComplete="username"
                      className="w-full bg-card border border-border rounded-xl py-2.5 pl-9 pr-3 text-sm font-bold text-ink placeholder:text-ink-faint focus:outline-none focus:border-indigo-500 transition-colors"
                      required
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-ink uppercase tracking-wider">
                      {tx('Парола', 'Password')}
                    </label>
                    <button
                      type="button"
                      onClick={() => { setActiveTab('forgot'); setError(''); setSuccess(''); }}
                      className="text-xs font-bold text-indigo-400 hover:underline cursor-pointer"
                    >
                      {tx('Забравена парола?', 'Forgot password?')}
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-3 text-ink-muted" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoComplete="current-password"
                      className="w-full bg-card border border-border rounded-xl py-2.5 pl-9 pr-10 text-sm font-bold text-ink placeholder:text-ink-faint focus:outline-none focus:border-indigo-500 transition-colors"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2 top-2 p-1.5 text-ink-muted hover:text-ink cursor-pointer"
                      title={showPassword ? tx('Скрий паролата', 'Hide password') : tx('Покажи паролата', 'Show password')}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-3 py-3 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs uppercase rounded-xl shadow-lg shadow-indigo-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  {loading ? tx('Влизане...', 'Signing in...') : tx('Влез в Акаунта', 'Sign In')}
                </button>
              </form>
            )}

            {/* FORGOT PASSWORD FORM */}
            {activeTab === 'forgot' && (
              <form onSubmit={handleForgotPassword} className="space-y-3.5 py-1">
                <div>
                  <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-1">
                    {tx('Вашият Имейл адрес', 'Your Email Address')}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3 top-3 text-ink-muted" />
                    <input
                      type="email"
                      placeholder={tx('напр. yoan@gmail.com', 'e.g. name@email.com')}
                      value={emailOrUsername}
                      onChange={(e) => setEmailOrUsername(e.target.value)}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoComplete="email"
                      className="w-full bg-card border border-border rounded-xl py-2.5 pl-9 pr-3 text-sm font-bold text-ink placeholder:text-ink-faint focus:outline-none focus:border-indigo-500 transition-colors"
                      required
                    />
                  </div>
                  <p className="text-xs text-ink-muted mt-1.5">
                    {tx('Ще ви изпратим линк за смяна на паролата в пощата.', 'We will send a password reset link to your email.')}
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('login')}
                    className="py-3 px-4 bg-card border border-border text-ink font-bold text-xs rounded-xl hover:bg-card-hover transition-colors cursor-pointer"
                  >
                    {tx('Назад', 'Back')}
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-3 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs uppercase rounded-xl shadow-lg shadow-indigo-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    {loading ? tx('Изпращане...', 'Sending...') : tx('Изпрати линк', 'Send Reset Link')}
                  </button>
                </div>
              </form>
            )}

            {/* REGISTER FORM */}
            {activeTab === 'register' && (
              <form onSubmit={handleRegister} className="space-y-3.5 py-1">
                <div>
                  <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-1">
                    {tx('Вашето Име (опционално)', 'Your Name (optional)')}
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3 top-3 text-ink-muted" />
                    <input
                      type="text"
                      placeholder={tx('напр. Йоан Зографов', 'e.g. John Doe')}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      autoCapitalize="words"
                      autoCorrect="off"
                      spellCheck={false}
                      className="w-full bg-card border border-border rounded-xl py-2.5 pl-9 pr-3 text-sm font-bold text-ink placeholder:text-ink-faint focus:outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-1">
                    {tx('Имейл адрес или Потребителско име *', 'Email Address or Username *')}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3 top-3 text-ink-muted" />
                    <input
                      type="text"
                      placeholder={tx('напр. yoan@gmail.com или yoan', 'e.g. name@email.com or username')}
                      value={emailOrUsername}
                      onChange={(e) => setEmailOrUsername(e.target.value)}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoComplete="username"
                      className="w-full bg-card border border-border rounded-xl py-2.5 pl-9 pr-3 text-sm font-bold text-ink placeholder:text-ink-faint focus:outline-none focus:border-indigo-500 transition-colors"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-1">
                    {tx('Парола (поне 6 символа) *', 'Password (min. 6 characters) *')}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-3 text-ink-muted" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoComplete="new-password"
                      className="w-full bg-card border border-border rounded-xl py-2.5 pl-9 pr-10 text-sm font-bold text-ink placeholder:text-ink-faint focus:outline-none focus:border-indigo-500 transition-colors"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2 top-2 p-1.5 text-ink-muted hover:text-ink cursor-pointer"
                      title={showPassword ? tx('Скрий паролата', 'Hide password') : tx('Покажи паролата', 'Show password')}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-1">
                    {tx('Повтори Паролата *', 'Confirm Password *')}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-3 text-ink-muted" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      placeholder="••••••••"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoComplete="new-password"
                      className="w-full bg-card border border-border rounded-xl py-2.5 pl-9 pr-3 text-sm font-bold text-ink placeholder:text-ink-faint focus:outline-none focus:border-indigo-500 transition-colors"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-3 py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs uppercase rounded-xl shadow-lg shadow-emerald-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  {loading ? tx('Създаване...', 'Creating...') : tx('Създай Нов Акаунт', 'Create Account')}
                </button>
              </form>
            )}

            {/* Continue as Guest fallback link */}
            {onContinueAsGuest && (
              <div className="text-center pt-3.5 border-t border-border/40 mt-3">
                <button
                  type="button"
                  onClick={onContinueAsGuest}
                  className="text-xs font-extrabold text-ink-muted hover:text-indigo-400 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer py-1 px-3 rounded-lg hover:bg-card"
                >
                  <Compass className="w-3.5 h-3.5 text-amber-400" />
                  <span>{tx('Или продължи като Гост (без профил) →', 'Or continue as Guest (no account) →')}</span>
                </button>
              </div>
            )}

          </>
        )}

      </div>
    </div>
  );
};

