// components/AuthModal.tsx
import React, { useState, useEffect } from 'react';
import { Icon } from './Icon';
import { generateAvatar } from '../utils/avatar';
import { getStoredReferralCode, REFERRAL_REWARD_DAYS } from '../utils/referral';

export interface AuthData {
    email: string;
    username: string;
    password: string;
    name?: string;
    profilePicture?: string;
}

interface AuthModalProps {
    isOpen: boolean;
    onClose: () => void;
    onLogin: (data: AuthData) => void;
    onRegister: (data: AuthData) => void;
    initialView?: 'login' | 'register';
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onLogin, onRegister, initialView = 'login' }) => {
    const [view, setView] = useState(initialView);
    const [email, setEmail] = useState('');
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [name, setName] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [imagePreview, setImagePreview] = useState<string | null>(null);

    useEffect(() => { setView(initialView); }, [initialView]);

    useEffect(() => {
        if (!isOpen) {
            setEmail(''); setUsername(''); setPassword(''); setName('');
            setImagePreview(null); setShowPassword(false);
        }
    }, [isOpen]);

    const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => setImagePreview(reader.result as string);
            reader.readAsDataURL(file);
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!email.trim()) { alert(view === 'login' ? 'Please enter your email or username.' : 'Please enter your email.'); return; }
        if (view === 'register') {
            if (!name.trim()) { alert('Please enter your full name.'); return; }
            if (!username.trim()) { alert('Please choose a username.'); return; }
            if (!password.trim() || password.length < 8) { alert('Password must be at least 8 characters.'); return; }
            onRegister({ email: email.trim().toLowerCase(), username: username.trim(), password, name, profilePicture: imagePreview || generateAvatar(name) });
        } else {
            onLogin({ email: email.trim().toLowerCase(), username: '', password });
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black bg-opacity-60 dark:bg-opacity-80 z-50 flex justify-center items-center p-4">
            <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-sm">
                <div className="p-6 relative">
                    <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
                        <Icon name="close" className="w-6 h-6" />
                    </button>

                    {/* Logo + heading */}
                    <div className="flex flex-col items-center mb-6">
                        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-500 to-amber-400 flex items-center justify-center mb-3 shadow-md shadow-indigo-200 dark:shadow-indigo-900/40">
                            <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6" xmlns="http://www.w3.org/2000/svg">
                                <path d="M3 9.5L12 3L21 9.5V20C21 20.5523 20.5523 21 20 21H15V15H9V21H4C3.44772 21 3 20.5523 3 20V9.5Z" fill="white"/>
                            </svg>
                        </div>
                        <h2 className="text-xl font-bold text-gray-800 dark:text-gray-200">
                            {view === 'login' ? 'Welcome back' : 'Create account'}
                        </h2>
                        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                            {view === 'login'
                              ? 'Log in to your account'
                              : getStoredReferralCode()
                                ? `You were invited — you and your friend each get a free ${REFERRAL_REWARD_DAYS}-day boost`
                                : 'Get started with NairaBulk'}
                        </p>
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-3">

                        {/* Register-only fields */}
                        {view === 'register' && (
                            <>
                                {/* Profile picture */}
                                <div className="flex flex-col items-center space-y-1.5 mb-1">
                                    <label htmlFor="profile-picture-upload" className="cursor-pointer">
                                        <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-700 flex items-center justify-center overflow-hidden border-2 border-dashed border-gray-300 dark:border-gray-600 hover:border-indigo-500 transition-colors">
                                            {imagePreview
                                                ? <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
                                                : <Icon name="camera" className="w-7 h-7 text-gray-400" />
                                            }
                                        </div>
                                    </label>
                                    <span className="text-xs text-gray-400">Profile photo (optional)</span>
                                    <input id="profile-picture-upload" type="file" className="sr-only" accept="image/*" onChange={handleImageChange} />
                                </div>

                                {/* Full name */}
                                <div>
                                    <label htmlFor="name" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Full Name</label>
                                    <input
                                        type="text" id="name" value={name}
                                        onChange={e => setName(e.target.value)}
                                        placeholder="Full name"
                                        className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-xl text-sm text-gray-900 dark:text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition-all"
                                        required
                                    />
                                </div>
                            </>
                        )}

                        {/* Email (or username when logging in) */}
                        <div>
                            <label htmlFor="email" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                {view === 'login' ? 'Email or username' : 'Email'}
                            </label>
                            <input
                                type={view === 'login' ? 'text' : 'email'}
                                id="email" value={email}
                                onChange={e => setEmail(e.target.value)}
                                placeholder={view === 'login' ? 'Email or username' : 'you@example.com'}
                                autoComplete={view === 'login' ? 'username' : 'email'}
                                autoCapitalize="none"
                                spellCheck={false}
                                className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-xl text-sm text-gray-900 dark:text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition-all"
                                required
                            />
                        </div>

                        {view === 'register' && (
                            <div>
                                <label htmlFor="username" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Username</label>
                                <input
                                    type="text" id="username" value={username}
                                    onChange={e => setUsername(e.target.value)}
                                    placeholder="Choose a username"
                                    autoComplete="username"
                                    className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-xl text-sm text-gray-900 dark:text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition-all"
                                    required
                                />
                            </div>
                        )}

                        {/* Password */}
                        <div>
                            <label htmlFor="password" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                Password
                            </label>
                            <div className="relative">
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    id="password" value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    placeholder="Enter your password"
                                    autoComplete={view === 'register' ? 'new-password' : 'current-password'}
                                    minLength={view === 'register' ? 8 : undefined}
                                    className="w-full pl-3 pr-10 py-2.5 bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-xl text-sm text-gray-900 dark:text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition-all"
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(v => !v)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                                >
                                    {showPassword
                                        ? <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" /></svg>
                                        : <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.641 0-8.573-3.007-9.963-7.178Z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" /></svg>
                                    }
                                </button>
                            </div>
                        </div>

                        <div className="pt-1">
                            <button
                                type="submit"
                                className="w-full bg-indigo-500 hover:bg-indigo-600 active:bg-indigo-700 text-white font-bold px-6 py-3 rounded-xl transition-colors shadow-md shadow-indigo-200 dark:shadow-indigo-900/30"
                            >
                                {view === 'login' ? 'Log In' : 'Create Account'}
                            </button>
                        </div>
                    </form>

                    <div className="mt-5 text-center">
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                            {view === 'login' ? "Don't have an account?" : 'Already have an account?'}
                            <button
                                onClick={() => { setView(view === 'login' ? 'register' : 'login'); setPassword(''); }}
                                className="font-semibold text-indigo-500 hover:text-indigo-600 ml-1"
                            >
                                {view === 'login' ? 'Sign up' : 'Log in'}
                            </button>
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
};
