import api from './api'

export const authService = {
  login: async (username, password) => {
    return api.post('/auth/login', { username, password })
  },

  ssoLogin: async (token) => {
    return api.post('/auth/sso-login', { token })
  },

  logout: async () => {
    return api.post('/auth/logout')
  },

  refreshToken: async (refreshToken) => {
    return api.post(
      '/auth/refresh',
      {},
      {
        headers: {
          Authorization: `Bearer ${refreshToken}`,
        },
      }
    )
  },

  getCurrentUser: async () => {
    return api.get('/auth/me')
  },
} 