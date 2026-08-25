<template>
  <a-modal :open="open" title="PilotAI 服务连接" :width="520" :closable="!required" :mask-closable="false"
    :keyboard="!required" :footer="null" centered @cancel="handleCancel">
    <div class="connection-tip">
      <ApiOutlined />
      <span>
        输入服务地址并完成登录，连接成功后选择本次使用的推理模型。
      </span>
    </div>

    <a-form ref="formRef" :model="formState" :rules="rules" layout="vertical" autocomplete="off">
      <div class="address-row">
        <a-form-item label="PilotAI 服务 IP 地址" name="serviceIp" class="ip-item">
          <a-input v-model:value="formState.serviceIp" placeholder="例如：121.4.120.85" :disabled="connecting" />
        </a-form-item>

        <a-form-item label="PilotAI 服务端口号" name="servicePort" class="port-item">
          <a-input v-model:value="formState.servicePort" placeholder="18790" :maxlength="5" :disabled="connecting" />
        </a-form-item>
      </div>

      <a-form-item label="用户名" name="username">
        <a-input v-model:value="formState.username" placeholder="请输入用户名" :disabled="connecting">
          <template #prefix>
            <UserOutlined />
          </template>
        </a-input>
      </a-form-item>

      <a-form-item label="密码" name="password">
        <a-input-password v-model:value="formState.password" placeholder="请输入密码" :disabled="connecting"
          @press-enter="handleConnect">
          <template #prefix>
            <LockOutlined />
          </template>
        </a-input-password>
      </a-form-item>

      <a-form-item label="推理模型选择" name="modelId">
        <a-select v-model:value="formState.modelId" :disabled="!connected || connecting" placeholder="连接成功后加载模型"
          option-label-prop="label">
          <a-select-option v-for="item in modelItems" :key="item.model_id" :value="item.model_id"
            :label="item.display_name">
            <div class="model-option">
              <span>{{ item.description }}</span>
              <small>
                {{ item.display_name }}（{{ item.model_name }}）
              </small>
            </div>
          </a-select-option>
        </a-select>
      </a-form-item>
    </a-form>

    <div class="connection-status">
      <span class="status-dot" :class="{ online: connected }" />
      <span>
        {{ connected ? '服务已连接' : '服务未连接' }}
      </span>
    </div>

    <div class="modal-actions">
      <a-button v-if="!required" @click="handleCancel">
        取消
      </a-button>

      <a-button :loading="connecting" @click="handleConnect">
        连接
      </a-button>

      <a-button type="primary" :disabled="!connected" :loading="confirming" @click="handleConfirm">
        确认
      </a-button>
    </div>
  </a-modal>
</template>

<script setup>
import { reactive, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import {
  ApiOutlined,
  LockOutlined,
  UserOutlined,
} from '@ant-design/icons-vue'
import {
  getModels,
  login,
  updateDefaultModel,
} from '../api/pilotai'
import { PilotApiError, setApiBaseUrl } from '../api/http'
import {
  DEFAULT_SERVICE_IP,
  DEFAULT_SERVICE_PORT,
  STORAGE_KEYS,
  buildApiBaseUrl,
  buildWsUrl,
} from '../constants/storage'
import { pilotSocket } from '../service/pilotSocket.js'

const props = defineProps({
  open: {
    type: Boolean,
    required: true,
  },
  required: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:open', 'connected'])

const formRef = ref(null)
const connecting = ref(false)
const confirming = ref(false)
const connected = ref(false)
const modelItems = ref([])
const serverDefaultModelId = ref(null)

const formState = reactive({
  serviceIp:
    sessionStorage.getItem(STORAGE_KEYS.serviceIp) ??
    DEFAULT_SERVICE_IP,
  servicePort:
    sessionStorage.getItem(STORAGE_KEYS.servicePort) ??
    DEFAULT_SERVICE_PORT,
  username: 'yuanhao',
  password: '123456',
  modelId: undefined,
})

function validateIPv4(_rule, value) {
  if (!value) {
    return Promise.reject(new Error('请输入 PilotAI 服务 IP 地址'))
  }

  const parts = value.trim().split('.')
  const valid =
    parts.length === 4 &&
    parts.every((part) => {
      if (!/^\d{1,3}$/.test(part)) return false
      const number = Number(part)
      return number >= 0 && number <= 255
    })

  return valid
    ? Promise.resolve()
    : Promise.reject(new Error('请输入正确的 IPv4 地址'))
}

function validatePort(_rule, value) {
  if (!value) {
    return Promise.reject(new Error('请输入 PilotAI 服务端口号'))
  }

  if (!/^\d+$/.test(value)) {
    return Promise.reject(new Error('端口号只能是数字'))
  }

  const port = Number(value)
  return port >= 1 && port <= 65535
    ? Promise.resolve()
    : Promise.reject(new Error('端口号范围应为 1～65535'))
}

const rules = {
  serviceIp: [
    { required: true, validator: validateIPv4, trigger: 'blur' },
  ],
  servicePort: [
    { required: true, validator: validatePort, trigger: 'blur' },
  ],
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
  ],
  modelId: [
    { required: true, message: '请选择推理模型', trigger: 'change' },
  ],
}

function persistServiceAddress() {
  sessionStorage.setItem(
    STORAGE_KEYS.serviceIp,
    formState.serviceIp.trim(),
  )
  sessionStorage.setItem(
    STORAGE_KEYS.servicePort,
    formState.servicePort.trim(),
  )
}

function normalizeModelId(value) {
  const modelId = Number(value)
  return Number.isInteger(modelId) && modelId > 0
    ? modelId
    : null
}

/**
 * 将当前登录账号信息提交给 C++。
 * CallBridge 不是浏览器原生对象，需要由 C++ 宿主程序注入到 window。
 */
function submitToCpp() {
  const pageData = {
    username: formState.username.trim(),
    password: formState.password,
    ip: formState.serviceIp,
    port: formState.servicePort,
  }

  const bridge = window.CallBridge

  if (!bridge || typeof bridge.invoke !== 'function') {
    console.warn(
      '[PilotAI] window.CallBridge.invoke 不存在，当前环境可能未注入 C++ Bridge。',
    )
    return false
  }

  try {
    bridge.invoke(
      'submitForm',
      JSON.stringify(pageData),
    )
    return true
  } catch (error) {
    console.error('[PilotAI] 调用 C++ Bridge 失败：', error)
    return false
  }
}

async function loadModelsFromCurrentToken() {
  const modelData = await getModels()

  // 实际接口中 model_id 有可能是字符串 "1"，
  // sessionStorage 取出的值也一定是字符串。
  // 统一转换为 Number，避免 Select 因 1 !== "1" 找不到 option，
  // 最终只能回显原始值 1 或 2。
  modelItems.value = (modelData.items ?? [])
    .map((item) => ({
      ...item,
      model_id: normalizeModelId(item.model_id),
    }))
    .filter((item) => item.model_id !== null)

  serverDefaultModelId.value = normalizeModelId(
    modelData.default_model_id,
  )

  const storedModelId = normalizeModelId(
    sessionStorage.getItem(STORAGE_KEYS.selectedModelId),
  )

  const storedExists = modelItems.value.some(
    (item) => item.model_id === storedModelId,
  )

  const fallbackModelId =
    serverDefaultModelId.value ??
    modelItems.value.find((item) => item.is_default)?.model_id ??
    modelItems.value[0]?.model_id ??
    null

  formState.modelId = storedExists
    ? storedModelId
    : fallbackModelId

  if (formState.modelId !== null) {
    sessionStorage.setItem(
      STORAGE_KEYS.selectedModelId,
      String(formState.modelId),
    )
  }
}

async function handleConnect() {
  try {
    await formRef.value?.validateFields([
      'serviceIp',
      'servicePort',
      'username',
      'password',
    ])

    connecting.value = true
    connected.value = false

    const apiBaseUrl = buildApiBaseUrl(
      formState.serviceIp,
      formState.servicePort,
    )
    setApiBaseUrl(apiBaseUrl)
    persistServiceAddress()

    const loginData = await login({
      username: formState.username.trim(),
      password: formState.password,
      client: {
        type: 'dp_ui',
        client_version: '0.1.0',
        intesim_version: '2026.R1',
      },
    })

    sessionStorage.setItem(
      STORAGE_KEYS.accessToken,
      loginData.access_token,
    )

    const wsUrl = buildWsUrl(
      formState.serviceIp,
      formState.servicePort,
      loginData.access_token,
    )

    await pilotSocket.connect(wsUrl)
    await loadModelsFromCurrentToken()

    connected.value = true
    submitToCpp()
    message.success('PilotAI 服务连接成功')
  } catch (error) {
    connected.value = false

    if (error instanceof PilotApiError) {
      message.error(error.message)
      return
    }

    if (error instanceof Error) {
      message.error(error.message)
      return
    }

    message.error('连接失败，请检查输入信息。')
  } finally {
    connecting.value = false
  }
}

async function handleConfirm() {
  try {
    await formRef.value?.validateFields(['modelId'])

    const selectedModelId = normalizeModelId(formState.modelId)

    if (!selectedModelId) {
      message.warning('请选择有效的推理模型。')
      return
    }

    formState.modelId = selectedModelId
    confirming.value = true

    if (selectedModelId !== serverDefaultModelId.value) {
      await updateDefaultModel(selectedModelId)
      serverDefaultModelId.value = selectedModelId
    }

    sessionStorage.setItem(
      STORAGE_KEYS.selectedModelId,
      String(selectedModelId),
    )

    message.success('连接与模型配置已保存')
    emit('connected')
    emit('update:open', false)
  } catch (error) {
    if (error instanceof PilotApiError || error instanceof Error) {
      message.error(error.message)
    }
  } finally {
    confirming.value = false
  }
}

function handleCancel() {
  if (props.required) {
    message.warning('请先完成登录连接。')
    return
  }
  emit('update:open', false)
}

async function restoreExistingConnection() {
  const token = sessionStorage.getItem(STORAGE_KEYS.accessToken)
  if (!token) {
    connected.value = false
    return
  }

  try {
    const apiBaseUrl = buildApiBaseUrl(
      formState.serviceIp,
      formState.servicePort,
    )
    setApiBaseUrl(apiBaseUrl)

    if (!pilotSocket.isOpen) {
      await pilotSocket.connect(
        buildWsUrl(
          formState.serviceIp,
          formState.servicePort,
          token,
        ),
      )
    }

    await loadModelsFromCurrentToken()
    connected.value = true
  } catch {
    connected.value = false
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      void restoreExistingConnection()
    }
  },
  { immediate: true },
)
</script>



<style scoped>
.connection-tip {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 12px 14px;
  margin-bottom: 18px;
  color: #52708e;
  line-height: 1.6;
  background: #eef6ff;
  border: 1px solid #d4e8fb;
  border-radius: 10px;
}

.address-row {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
}

.ip-item {
  flex: 1;
}

.port-item {
  width: 150px;
  min-width: 120px;
}

@media (max-width: 420px) {
  .address-row {
    flex-direction: column;
  }

  .port-item {
    width: 100%;
  }
}

.model-option {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.model-option small {
  color: #8a96a3;
}

.connection-status {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: -4px;
  color: #6b7785;
}

.status-dot {
  width: 9px;
  height: 9px;
  background: #a9b2bc;
  border-radius: 50%;
}

.status-dot.online {
  background: #16b777;
  box-shadow: 0 0 0 4px rgba(22, 183, 119, 0.12);
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 22px;
}
:deep(.ant-modal) {
  width: min(520px, calc(100vw - 32px)) !important;
  max-width: calc(100vw - 32px);
}

:deep(.ant-modal-content) {
  min-width: 0;
}

@media (max-width: 360px) {
  :deep(.ant-modal) {
    margin: 8px;
  }

  .modal-actions {
    flex-wrap: wrap;
  }
}
</style>
