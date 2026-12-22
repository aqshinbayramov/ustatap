import React, { createContext, useContext, useState, useEffect } from 'react';
import { apiRequest } from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [masterProfile, setMasterProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  async function loadCurrentUser() {
    const token = localStorage.getItem('ustatap_token');
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest('/auth/me');
      setUser(data.user);
      setMasterProfile(data.masterProfile || null);
    } catch {
      localStorage.removeItem('ustatap_token');
      setUser(null);
      setMasterProfile(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCurrentUser();
  }, []);

  async function login(email, password) {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (data.requiresVerification) {
      return data;
    }
    localStorage.setItem('ustatap_token', data.token);
    await loadCurrentUser();
    return data;
  }

  async function adminLogin(email, password) {
    const data = await apiRequest('/auth/admin-login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    localStorage.setItem('ustatap_token', data.token);
    await loadCurrentUser();
    return data.user;
  }

  async function register(payload) {
    const data = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (data.requiresVerification) {
      return data;
    }
    localStorage.setItem('ustatap_token', data.token);
    await loadCurrentUser();
    return data;
  }

  async function sendOtp(userId, channel) {
    return apiRequest('/auth/send-otp', {
      method: 'POST',
      body: JSON.stringify({ userId, channel }),
    });
  }

  async function verifyOtp(userId, code) {
    const data = await apiRequest('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ userId, code }),
    });
    localStorage.setItem('ustatap_token', data.token);
    await loadCurrentUser();
    return data;
  }

  async function updateContact(userId, email, phone) {
    return apiRequest('/auth/update-contact', {
      method: 'PATCH',
      body: JSON.stringify({ userId, email, phone }),
    });
  }

  function logout() {
    localStorage.removeItem('ustatap_token');
    setUser(null);
    setMasterProfile(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        masterProfile,
        loading,
        login,
        adminLogin,
        register,
        sendOtp,
        verifyOtp,
        updateContact,
        logout,
        refreshUser: loadCurrentUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}