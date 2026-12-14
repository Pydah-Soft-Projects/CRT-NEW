import React, { createContext, useContext, useState, useEffect } from 'react'
import { authService } from '../services/auth'

export const AuthContext = React.createContext();

const sanitizeUserForStorage = (userObj, stripAllPhotos = false) => {
  if (!userObj || typeof userObj !== 'object') return userObj
  const copy = { ...userObj }
  const isLargePhoto = (val) =>
    typeof val === 'string' && (val.startsWith('data:') || val.length > 4096)

  if (stripAllPhotos || isLargePhoto(copy.photo)) {
    delete copy.photo
  }
  if (stripAllPhotos || isLargePhoto(copy.student_photo)) {
    delete copy.student_photo
  }
  return copy
}

export const persistUserToStorage = (userObj) => {
  if (!userObj) return
  try {
    localStorage.setItem('user', JSON.stringify(sanitizeUserForStorage(userObj, false)))
  } catch (err) {
    try {
      localStorage.setItem('user', JSON.stringify(sanitizeUserForStorage(userObj, true)))
    } catch (innerErr) {
      console.warn('Unable to persist user to localStorage:', innerErr)
    }
  }
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    const initializeAuth = async () => {
      const urlParams = new URLSearchParams(window.location.search)
      const incomingSsoToken = urlParams.get('token')
      if (incomingSsoToken) {
        localStorage.removeItem('access_token')
        localStorage.removeItem('refresh_token')
        localStorage.removeItem('user')
        setUser(null)
        setLoading(false)
        return
      }

      const token = localStorage.getItem('access_token')
      const storedUser = localStorage.getItem('user')
      console.log('AuthContext useEffect token:', token)
      console.log('AuthContext storedUser:', storedUser)
      
      if (token && token !== 'null' && token !== 'undefined') {
        // First, try to restore user from localStorage as fallback
        if (storedUser) {
          try {
            const parsedUser = JSON.parse(storedUser)
            console.log('Restoring user from localStorage:', parsedUser)
            setUser(parsedUser)
          } catch (e) {
            console.error('Failed to parse stored user:', e)
          }
        }

        // Then try to get fresh user data from API with timeout
        const apiCallPromise = authService.getCurrentUser()
        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('API timeout')), 5000)
        )

        try {
          const userData = await Promise.race([apiCallPromise, timeoutPromise])
          console.log('Raw userData response:', userData)
          console.log('userData.data:', userData.data)
          console.log('userData.data.data:', userData.data?.data)
          // Robust extraction: handle all possible backend response shapes
          const freshUser = userData.data?.user || userData.data?.data || userData.data || userData
          console.log('Got fresh user data from API:', freshUser)
          setUser(freshUser)
          // Store the fresh user data safely without exceeding localStorage quota
          persistUserToStorage(freshUser)
        } catch (error) {
          console.error('Failed to get current user:', error)
          console.log('Error details:', error.message, error.response?.status)
          
          // Only clear tokens if it's an authentication error (401, 403)
          if (error.response?.status === 401 || error.response?.status === 403) {
            console.log('Authentication error, clearing session')
            localStorage.removeItem('access_token')
            localStorage.removeItem('refresh_token')
            localStorage.removeItem('user')
            setUser(null)
          } else {
            // For network errors, timeouts, or CORS issues, keep the existing user state
            console.warn('Network/timeout error during auth check, keeping existing session')
            // If we don't have a user from localStorage, we might need to clear
            if (!storedUser) {
              console.log('No stored user found, clearing session')
              localStorage.removeItem('access_token')
              localStorage.removeItem('refresh_token')
              setUser(null)
            } else {
              console.log('Keeping existing user session from localStorage')
            }
          }
        } finally {
          setLoading(false)
        }
      } else {
        console.log('No token found, user not authenticated')
        setLoading(false)
      }
    }

    initializeAuth()
  }, [])

  const login = async (username, password) => {
    try {
      setLoading(true)
      setError(null)
      const response = await authService.login(username, password)
      // Robust extraction: handle all possible backend response shapes
      const userData = response.data?.user || response.data?.data?.user || response.data?.data || response.data
      const access_token = response.data?.access_token || response.data?.data?.access_token
      const refresh_token = response.data?.refresh_token || response.data?.data?.refresh_token
      console.log('AuthContext login userData:', userData)
      localStorage.setItem('access_token', access_token)
      localStorage.setItem('refresh_token', refresh_token)
      localStorage.setItem('crt_login_method', 'direct')
      persistUserToStorage(userData)
      setUser(userData)
      return userData
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed')
      throw err
    } finally {
      setLoading(false)
    }
  }

  const ssoLogin = async (token) => {
    try {
      setLoading(true)
      setError(null)
      const response = await authService.ssoLogin(token)
      const userData = response.data?.user || response.data?.data?.user || response.data?.data || response.data
      const access_token = response.data?.access_token || response.data?.data?.access_token
      const refresh_token = response.data?.refresh_token || response.data?.data?.refresh_token
      localStorage.setItem('access_token', access_token)
      localStorage.setItem('refresh_token', refresh_token)
      localStorage.setItem('crt_login_method', 'sso')
      persistUserToStorage(userData)
      setUser(userData)
      return userData
    } catch (err) {
      setError(err.response?.data?.message || 'SSO login failed')
      throw err
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const isSsoSession = localStorage.getItem('crt_login_method') === 'sso'
    if (window.PydahSwitcher) {
      if (user && isSsoSession) {
        const token = localStorage.getItem('access_token')
        window.PydahSwitcher.init({
          currentPortal: 'crt-portal',
          token,
          user,
          position: 'bottom-right'
        })
      } else {
        window.PydahSwitcher.setSession({ token: null, user: null })
      }
    }
    window.dispatchEvent(new Event('pydah_session_updated'))
  }, [user])

  const logout = async () => {
    const wasSsoLogin = localStorage.getItem('crt_login_method') === 'sso'
    try {
      console.log('Logout initiated')
      await authService.logout()
      console.log('Logout API call successful')
    } catch (err) {
      console.error('Logout error:', err)
      // Even if the API call fails, we should still clear local storage
    } finally {
      console.log('Clearing local storage and user state')
      localStorage.removeItem('access_token')
      localStorage.removeItem('refresh_token')
      localStorage.removeItem('user')
      localStorage.removeItem('pydah_authorized_portals')
      localStorage.removeItem('crt_login_method')
      window.PydahSwitcher?.setSession({ token: null, user: null })
      window.dispatchEvent(new Event('pydah_session_updated'))
      setUser(null)
      setError(null)
      console.log('Logout completed')
      if (wasSsoLogin) {
        const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
        const crmUrl = import.meta.env.VITE_CRM_URL || (isLocal ? 'http://localhost:5173' : 'https://crm.pydah.edu.in')
        window.location.href = crmUrl
      }
    }
  }

  const refreshToken = async () => {
    try {
      const refresh_token = localStorage.getItem('refresh_token')
      if (!refresh_token) {
        throw new Error('No refresh token')
      }

      const response = await authService.refreshToken(refresh_token)
      const { access_token } = response.data

      localStorage.setItem('access_token', access_token)
      return access_token
    } catch (err) {
      logout()
      throw err
    }
  }

  const refreshUser = async () => {
    try {
      const userData = await authService.getCurrentUser()
      const freshUser = userData.data?.user || userData.data?.data || userData.data || userData
      setUser(freshUser)
      persistUserToStorage(freshUser)
      return freshUser
    } catch (error) {
      console.error('Failed to refresh user data:', error)
      throw error
    }
  }

  // Remove forgotPassword and resetPassword functions
  const value = {
    user,
    loading,
    error,
    login,
    ssoLogin,
    logout,
    refreshToken,
    refreshUser,
    setUser,          // exposed so SSOLogin can update auth state directly
    isAuthenticated: !!user,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
} 