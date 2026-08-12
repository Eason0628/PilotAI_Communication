import axios from 'axios'
import { STORAGE_KEYS } from '../constants/storage'

export class PilotApiError extends Error {
  constructor(code, message, details = null, status) {
    super(message)
    this.name = 'PilotApiError'
    this.code = code
    this.details = details
    this.status = status
  }
}

export function isUnauthorizedError(error) {
  if (!(error instanceof PilotApiError)) {
    return false
  }

  return (
    error.status === 401 ||
    ['IUNAUTHORIZED', 'UNAUTHORIZED', 'HTTP_401'].includes(error.code)
  )
}

const apiClient = axios.create({
  timeout: 20_000,
})

apiClient.interceptors.request.use((config) => {
  const token = sessionStorage.getItem(STORAGE_KEYS.accessToken)

  // 登录接口不附加旧 Token，避免失效 Token 干扰登录。
  if (token && !String(config.url ?? '').includes('/auth/login')) {
    config.headers.Authorization = `Bearer ${token}`
  }

  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      throw new PilotApiError(
        'HTTP_401',
        '登录状态已失效，请重新连接。',
        error.response.data,
        401,
      )
    }

    throw error
  },
)

export function setApiBaseUrl(baseURL) {
  apiClient.defaults.baseURL = baseURL
  sessionStorage.setItem(STORAGE_KEYS.apiBaseUrl, baseURL)
}

export function restoreApiBaseUrl() {
  const baseURL = sessionStorage.getItem(STORAGE_KEYS.apiBaseUrl)
  if (baseURL) {
    apiClient.defaults.baseURL = baseURL
  }
  return baseURL
}

export function unwrap(response) {
  const body = response.data

  if (!body.success) {
    throw new PilotApiError(
      body.error?.code ?? 'BUSINESS_ERROR',
      body.error?.message ?? '请求失败。',
      body.error?.details ?? null,
      response.status,
    )
  }

  if (body.data === undefined) {
    throw new PilotApiError(
      'EMPTY_DATA',
      '接口返回 success=true，但缺少 data 字段。',
      body,
      response.status,
    )
  }

  return body.data
}

export default apiClient
