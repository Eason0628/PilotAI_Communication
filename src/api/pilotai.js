import apiClient, { unwrap } from './http'

export async function login(payload) {
  const response = await apiClient.post('/auth/login', payload)
  return unwrap(response)
}

export async function getModels() {
  const response = await apiClient.get('/dp/models')
  return unwrap(response)
}

export async function updateDefaultModel(modelId) {
  const response = await apiClient.put('/dp/models/default', {
    model_id: modelId,
  })

  // 某些后端更新接口成功时 data 可能为空，因此单独处理。
  if (!response.data.success) {
    return unwrap(response)
  }

  return response.data.data
}

export async function getSessions() {
  const response = await apiClient.get('/dp/sessions')
  return unwrap(response).items ?? []
}

export async function getSessionDetail(sessionKey) {
  const encodedSessionKey = encodeURIComponent(sessionKey)
  const response = await apiClient.get(
    `/dp/sessions/${encodedSessionKey}`,
  )
  return unwrap(response)
}

/**
 * 创建会话。
 * POST /api/pilotai/v1/dp/sessions
 */
export async function createSession() {
  const response = await apiClient.post('/dp/sessions', {})
  return unwrap(response)
}