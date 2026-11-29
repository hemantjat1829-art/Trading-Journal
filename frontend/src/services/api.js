
export class ApiError extends Error {
  constructor(message, status = 0, detail = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

async function request(path, options = {}) {
  try {
    if (!window.TradingJournalAuth) {
      throw new ApiError('Clerk authentication script is not loaded.', 0);
    }

    const auth = await window.TradingJournalAuth;
    const headers = new Headers(options.headers || {});

    if (!(options.body instanceof FormData) && options.body) {
      headers.set('Content-Type', 'application/json');
    }

    return await auth.api(path, { ...options, headers });
  } catch (error) {
    if (error instanceof ApiError) throw error;

    throw new ApiError(
      error.message || 'Unable to complete the API request.',
      error.status || 0,
      error.detail || null
    );
  }
}

export const api = {
  // Authentication and trader profile
  me: () => request('/api/me'),

  onboarding: (consent, timezone = 'Asia/Kolkata') =>
    request('/api/onboarding', {
      method: 'POST',
      body: JSON.stringify({ consent, timezone }),
    }),

  // Trader statistics
  summary: (_token, accountType, currency) => {
    const params = new URLSearchParams({
      account_type: accountType,
      currency,
    });
    return request(`/api/stats/summary?${params}`);
  },

  daily: (_token, accountType, currency, start, end) => {
    const params = new URLSearchParams({
      account_type: accountType,
      currency,
    });
    if (start) params.set('start', start);
    if (end) params.set('end', end);
    return request(`/api/stats/daily?${params}`);
  },

  pairs: (_token, accountType, currency) => {
    const params = new URLSearchParams({
      account_type: accountType,
      currency,
    });
    return request(`/api/stats/pairs?${params}`);
  },

  upload: (_token, file, accountType, currency) => {
    const form = new FormData();
    form.append('file', file);
    form.append('account_type', accountType);
    form.append('currency', currency);

    return request('/api/uploads', {
      method: 'POST',
      body: form,
    });
  },

  // Admin dashboard
  adminOverview: () =>
    request('/api/admin/overview'),

  adminUsers: (search = '') => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('q', search.trim());

    const query = params.toString();
    return request(`/api/admin/users${query ? `?${query}` : ''}`);
  },

  updateUserStatus: (userId, isActive) =>
    request(`/api/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    }),

  addReferredTraders: (traderIds) =>
    request('/api/admin/referred-traders', {
      method: 'POST',
      body: JSON.stringify({ trader_ids: traderIds }),
    }),
};
