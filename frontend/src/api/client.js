// Centralized API client for ThinkbookLM

let activeCsrfToken = '';
let onUnauthorizedCallback = null;

export function setCsrfToken(token) {
  activeCsrfToken = token || '';
}

export function getCsrfToken() {
  if (activeCsrfToken) return activeCsrfToken;
  // Try reading from thinkbook_csrf cookie
  const match = document.cookie.match(/(?:^|;\s*)thinkbook_csrf=([^;]+)/);
  if (match) {
    activeCsrfToken = decodeURIComponent(match[1]);
  }
  return activeCsrfToken;
}

export function setUnauthorizedHandler(callback) {
  onUnauthorizedCallback = callback;
}

export async function apiFetch(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = { ...(options.headers || {}) };

  // Attach CSRF token on state-changing requests
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
    const token = getCsrfToken();
    if (token && !headers['X-CSRF-Token']) {
      headers['X-CSRF-Token'] = token;
    }
  }

  // Ensure credentials are always included so HTTP-only cookies are sent
  const fetchOptions = {
    ...options,
    method,
    headers,
    credentials: 'include',
  };

  const response = await fetch(url, fetchOptions);

  if (response.status === 401) {
    if (onUnauthorizedCallback && !url.includes('/auth/login') && !url.includes('/auth/register')) {
      onUnauthorizedCallback();
    }
  }

  return response;
}

// Global fetch wrapper to ensure credentials & CSRF are sent for all /api calls
const originalFetch = window.fetch;
window.fetch = async function (input, init = {}) {
  const url = typeof input === 'string' ? input : input.url;
  if (typeof url === 'string' && (url.startsWith('/api') || url.startsWith('/auth') || url.includes('/api/'))) {
    const method = (init.method || 'GET').toUpperCase();
    const headers = new Headers(init.headers || {});

    if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
      const token = getCsrfToken();
      if (token && !headers.has('X-CSRF-Token')) {
        headers.set('X-CSRF-Token', token);
      }
    }

    const modifiedInit = {
      ...init,
      headers,
      credentials: init.credentials || 'include',
    };

    const res = await originalFetch(input, modifiedInit);
    if (res.status === 401 && onUnauthorizedCallback && !url.includes('/auth/login') && !url.includes('/auth/register')) {
      onUnauthorizedCallback();
    }
    return res;
  }
  return originalFetch(input, init);
};

export async function loginApi(email, password) {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || 'Login failed.');
  }
  setCsrfToken(data.csrf_token);
  return data;
}

export async function registerApi(fullName, email, password, confirmPassword) {
  const res = await apiFetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      full_name: fullName,
      email,
      password,
      confirm_password: confirmPassword,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || 'Registration failed.');
  }
  setCsrfToken(data.csrf_token);
  return data;
}

export async function logoutApi() {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } finally {
    setCsrfToken('');
  }
}

export async function getMeApi() {
  const res = await apiFetch('/api/auth/me');
  if (!res.ok) {
    return null;
  }
  const data = await res.json();
  setCsrfToken(data.csrf_token);
  return data;
}

export async function chatRagApi({
  message,
  notebookId,
  documentIds = [],
  history = [],
  topK = 5,
  temperature = 0.3,
}) {
  const payload = {
    message,
    notebook_id: notebookId,
    document_ids: documentIds,
    history,
    top_k: topK,
    temperature,
  };

  const res = await apiFetch('/api/chat/rag', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errorMsg = data.detail || `Server error (${res.status})`;
    throw new Error(errorMsg);
  }

  return data;
}

export async function deleteNotebookApi(notebookId) {
  const res = await apiFetch(`/api/notebooks/${notebookId}`, { method: 'DELETE' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Failed to delete notebook (${res.status})`);
  return data;
}

export async function deleteDocumentApi(documentId) {
  const res = await apiFetch(`/api/documents/${documentId}`, { method: 'DELETE' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Failed to delete document (${res.status})`);
  return data;
}

export async function reindexDocumentApi(documentId) {
  const res = await apiFetch(`/api/documents/${documentId}/reindex`, { method: 'POST' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Failed to re-index document (${res.status})`);
  return data;
}

export async function getChatHistoryApi(notebookId) {
  const res = await apiFetch(`/api/chat/notebooks/${notebookId}/messages`);
  const data = await res.json().catch(() => []);
  if (!res.ok) throw new Error(data.detail || `Failed to load chat history (${res.status})`);
  return data;
}

export async function clearChatHistoryApi(notebookId) {
  const res = await apiFetch(`/api/chat/notebooks/${notebookId}/messages`, { method: 'DELETE' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Failed to clear chat history (${res.status})`);
  return data;
}

export async function summarizeSourcesApi({ notebookId, documentIds = [], temperature = 0.3 }) {
  const res = await apiFetch('/api/chat/summarize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      notebook_id: notebookId,
      document_ids: documentIds,
      temperature,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Summarization failed (${res.status})`);
  return data;
}

export async function getNotesApi(notebookId) {
  const res = await apiFetch(`/api/notebooks/${notebookId}/notes`);
  const data = await res.json().catch(() => []);
  if (!res.ok) throw new Error(data.detail || `Failed to load notes (${res.status})`);
  return data;
}

export async function createNoteApi(notebookId, { title, content }) {
  const res = await apiFetch(`/api/notebooks/${notebookId}/notes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, content }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Failed to create note (${res.status})`);
  return data;
}

export async function deleteNoteApi(noteId) {
  const res = await apiFetch(`/api/notes/${noteId}`, { method: 'DELETE' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Failed to delete note (${res.status})`);
  return data;
}

export async function getStudioArtifactsApi(notebookId) {
  const res = await apiFetch(`/api/notebooks/${notebookId}/studio`);
  const data = await res.json().catch(() => []);
  if (!res.ok) throw new Error(data.detail || `Failed to load studio creations (${res.status})`);
  return data;
}

export async function generateStudioArtifactApi(notebookId, toolId, { documentIds = [], temperature = 0.3 } = {}) {
  const res = await apiFetch(`/api/notebooks/${notebookId}/studio/${toolId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ document_ids: documentIds, temperature }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Failed to generate ${toolId} (${res.status})`);
  return data;
}

export async function deleteStudioArtifactApi(artifactId) {
  const res = await apiFetch(`/api/studio/${artifactId}`, { method: 'DELETE' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Failed to delete studio creation (${res.status})`);
  return data;
}

export async function addWebSourceApi(notebookId, { queryOrUrl, mode = 'web' }) {
  const res = await apiFetch(`/api/notebooks/${notebookId}/sources/web`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query_or_url: queryOrUrl, mode }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Failed to add web source (${res.status})`);
  return data;
}

export async function getServicesHealthApi() {
  const res = await apiFetch('/api/health/services');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Failed to check services (${res.status})`);
  return data;
}

