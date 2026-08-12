export const STORAGE_KEYS = {
  accessToken: 'pilotai_access_token',
  apiBaseUrl: 'pilotai_api_base_url',
  serviceIp: 'pilotai_service_ip',
  servicePort: 'pilotai_service_port',
  selectedModelId: 'pilotai_selected_model_id',
}

export const DEFAULT_SERVICE_IP = '121.4.120.85'
export const DEFAULT_SERVICE_PORT = '18790'

export function buildApiBaseUrl(ip, port) {
  return `http://${ip.trim()}:${port.trim()}/api/pilotai/v1`
}

export function buildWsUrl(ip, port, token) {
  return `ws://${ip.trim()}:${port.trim()}/api/pilotai/v1/ws/dp-ui?token=${encodeURIComponent(token)}`
}
