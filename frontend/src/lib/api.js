const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api'

function apiUrl(path) {
  const normalizedBase = API_BASE_URL.replace(/\/$/, '')
  const normalizedPath = path.startsWith('/') ? path : `/${path}`

  return `${normalizedBase}${normalizedPath}`
}

export function assetUrl(path) {
  if (!path || path.startsWith('blob:') || path.startsWith('data:') || path.startsWith('http')) {
    return path || ''
  }

  const apiUrl = new URL(API_BASE_URL, window.location.origin)

  if (path.startsWith('/')) {
    return `${apiUrl.origin}${path}`
  }

  const basePath = apiUrl.pathname.endsWith('.php')
    ? apiUrl.pathname.slice(0, apiUrl.pathname.lastIndexOf('/') + 1)
    : `${apiUrl.pathname.replace(/\/$/, '')}/`

  return `${apiUrl.origin}${basePath}${path}`
}

async function request(path, options = {}, token) {
  const headers = new Headers(options.headers || {})

  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(apiUrl(path), {
    ...options,
    headers,
  })

  const text = await response.text()
  let payload = null

  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = { message: text }
    }
  }

  if (!response.ok) {
    throw new Error(payload?.message || `Erro ao comunicar com a API (${response.status})`)
  }

  return payload
}

function uploadRequest(path, formData, token, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', apiUrl(path))

    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    }

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || typeof onProgress !== 'function') return
      onProgress(Math.round((event.loaded / event.total) * 100))
    }

    xhr.onload = () => {
      let payload = null
      if (xhr.responseText) {
        try {
          payload = JSON.parse(xhr.responseText)
        } catch {
          payload = { message: xhr.responseText }
        }
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(payload?.message || `Erro ao comunicar com a API (${xhr.status})`))
        return
      }

      resolve(payload)
    }

    xhr.onerror = () => reject(new Error('Falha de conexao durante o upload.'))
    xhr.onabort = () => reject(new Error('Upload cancelado.'))
    xhr.send(formData)
  })
}

async function downloadRequest(path, token) {
  const headers = new Headers()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(apiUrl(path), { headers })
  if (!response.ok) {
    const text = await response.text()
    let payload = null
    if (text) {
      try {
        payload = JSON.parse(text)
      } catch {
        payload = { message: text }
      }
    }
    throw new Error(payload?.message || `Erro ao baixar arquivo (${response.status})`)
  }

  const blob = await response.blob()
  const disposition = response.headers.get('Content-Disposition') || ''
  const match = disposition.match(/filename="?([^"]+)"?/i)

  return {
    blob,
    filename: match?.[1] || 'backup-imagens-canhotos.zip',
  }
}

export const api = {
  login(credentials) {
    return request('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    })
  },
  me(token) {
    return request('/me', {}, token)
  },
  listCanhotos(token, params = {}) {
    const query = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== '' && value != null),
    )

    return request(`/canhotos${query.size ? `?${query}` : ''}`, {}, token)
  },
  createCanhoto(token, formData, options = {}) {
    return uploadRequest('/canhotos', formData, token, options.onProgress)
  },
  updateCanhotoNf(token, id, data) {
    return request(`/canhotos/${id}/nf`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }, token)
  },
  reviewCanhoto(token, id, data) {
    return request(`/canhotos/${id}/review`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }, token)
  },
  deleteCanhoto(token, id) {
    return request(`/canhotos/${id}`, { method: 'DELETE' }, token)
  },
  dashboardMaster(token) {
    return request('/dashboard/master', {}, token)
  },
  backupImages(token) {
    return downloadRequest('/backup/images', token)
  },
  listUsers(token) {
    return request('/users', {}, token)
  },
  createUser(token, data) {
    return request('/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }, token)
  },
  updateUser(token, id, data) {
    return request(`/users/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }, token)
  },
  grantAccess(token, id, data) {
    return request(`/users/${id}/access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }, token)
  },
}
